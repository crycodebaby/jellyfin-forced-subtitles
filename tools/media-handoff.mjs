// Isolierter Smairys-Pilot. Nur explizit freigegebene Redaktionsergebnisse übernehmen.
import { createHash, randomUUID, sign } from 'node:crypto';
import { closeSync, createReadStream, linkSync, lstatSync, openSync, unlinkSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { assertSource, editorialApproval } from '../subtitle-queue.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const canonical = data => JSON.stringify(data, Object.keys(data).sort());
const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const schema = 0x534d4f31;
function check(value) {
    if (!value) throw new Error('Ungültige oder geänderte Übergabedaten.');
}

function atomic(db, run) {
    db.exec('BEGIN IMMEDIATE');
    try {
        const result = run();
        db.exec('COMMIT');
        return result;
    } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw error;
    }
}

export function createOutbox(file) {
    const stage = file + '.' + randomUUID() + '.partial';
    closeSync(openSync(stage, 'wx', 0o600));
    try {
        initialize(stage);
        linkSync(stage, file);
    } finally { unlinkSync(stage); }
}

function initialize(stage) {
    const db = new DatabaseSync(stage);
    try {
        db.exec(`PRAGMA synchronous=FULL; BEGIN IMMEDIATE;
            PRAGMA application_id=${schema};
            CREATE TABLE delivery(
                id TEXT PRIMARY KEY, releaseKey TEXT UNIQUE NOT NULL, scope TEXT NOT NULL,
                payload TEXT NOT NULL, fingerprint TEXT NOT NULL,
                state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
                due INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0,
                receipt TEXT
            ) STRICT;
            CREATE INDEX delivery_due ON delivery(scope,state,due);
            COMMIT`);
    } finally { db.close(); }
}

function targetOf(job) {
    const { editionId, assetRevision, audioTrackId, audioIndex, durationMs } = job.target;
    const target = { schemaVersion: 1, timeBase: 'edition-ms', language: 'de', purpose: 'forced', format: 'srt',
        rulesVersion: 1, editionId, assetRevision, audioTrackId, audioIndex, durationMs };
    check(canonical(target) === canonical(job.target) && typeof editionId === 'string' && editionId &&
        validHash(assetRevision) && audioTrackId === hash(assetRevision + '/' + audioIndex) &&
        Number.isSafeInteger(audioIndex) && audioIndex >= 0 &&
        Number.isSafeInteger(durationMs) && durationMs > 0 && (job.expectedPreviousRevision === null ||
        typeof job.expectedPreviousRevision === 'string'));
    return target;
}

// Vom vertrauenswürdigen Redaktionsaufruf vor der Übergabe festgelegte Entscheidung.
// Kein Zugriff auf das Signiermaterial über die serialisierbaren Auftragsdaten.
const signingKeys = new WeakMap();
export function approveHandoff(job, decision, key, evidence) {
    check(key?.type === 'private' && key.asymmetricKeyType === 'ed25519');
    const fields = { ...targetOf(job), expectedPreviousRevision: job.expectedPreviousRevision, decision };
    if (decision === 'publish' || (decision === 'not_required' && evidence !== undefined)) {
        check(validHash(evidence));
        fields.approvedRevision = evidence;
    } else {
        if (decision === 'restore') {
            check(evidence?.editionId === fields.editionId && evidence.audioTrackId === fields.audioTrackId &&
                evidence.assetRevision === fields.assetRevision && validHash(evidence.sha256) &&
                validHash(evidence.vttHash) && typeof evidence.revision === 'string' && evidence.verifiedAt);
            fields.restoreRevision = evidence.revision;
            fields.restoreSha256 = evidence.sha256;
            fields.restoreVttHash = evidence.vttHash;
        } else check(['not_required','withdraw'].includes(decision) && evidence === undefined);
        fields.approvedRevision = hash(canonical(fields));
    }
    signingKeys.set(fields, key);
    return Object.freeze(fields);
}

// Unabhängige Kontrolle der Texte und Zeiten gegen das SRT-Original für das enge Pilotformat.
function expectedVtt(srt) {
    const blocks = srt.replace(/^\uFEFF/, '').replaceAll('\r\n','\n').replace(/\n+$/, '').split(/\n{2,}/);
    const lines = blocks.map((block, index) => {
        const [number, timing, ...text] = block.split('\n');
        check(number === String(index + 1) && timing && text.length);
        const escaped = text.join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        return timing.replaceAll(',', '.') + '\n' + escaped;
    });
    return 'WEBVTT\n\n' + lines.join('\n\n') + '\n';
}

// Keine Zugangsdaten, Filmpfade, Rohtranskripte oder internen Redaktionsnotizen im Auftrag.
export function openOutbox(file) {
    check(lstatSync(file).isFile());
    const db = new DatabaseSync(file, { timeout: 500 });
    try {
        db.exec('PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT');
        check(db.prepare('PRAGMA application_id').get().application_id === schema &&
            db.prepare('PRAGMA quick_check').get().quick_check === 'ok');
        db.prepare('SELECT id,releaseKey,scope,payload,fingerprint,state,attempts,due,version,receipt FROM delivery LIMIT 0').all();
    } catch (error) { db.close(); throw error; }
    const running = new Set();
    const dispatching = new Set();
    function enqueue(job, approval, fields) {
        const target = targetOf(job);
        const key = signingKeys.get(approval);
        check(key && Object.entries(target).every(([k,v]) => approval[k] === v) &&
            job.expectedPreviousRevision === approval.expectedPreviousRevision);
        const release = { ...approval, ...fields };
        const releaseKey = hash(canonical(release));
        return atomic(db, () => {
            const previous = db.prepare('SELECT id FROM delivery WHERE releaseKey=?').get(releaseKey);
            if (previous) return previous.id;
            const operationId = randomUUID();
            const approved = { ...release, operationId, approvedAt: new Date().toISOString() };
            const signature = sign(null, Buffer.from(canonical(approved)), key).toString('base64url');
            const payload = canonical({ ...approved, signature });
            db.prepare('INSERT INTO delivery(id,releaseKey,scope,payload,fingerprint) VALUES(?,?,?,?,?)')
                .run(operationId, releaseKey, hash(canonical(target)), payload, hash(payload));
            return operationId;
        });
    }

    async function queueApproved(folder, job, approval) {
        check(signingKeys.has(approval) && approval.decision === 'publish');
        const target = targetOf(job);
        const { state, contents, assertCurrent, receiptSha256 } = editorialApproval(folder);
        check(approval.approvedRevision === receiptSha256 && state.source.audioStreamIndex === target.audioIndex &&
            state.source.durationMs === target.durationMs && contents.length <= 2 * 1024 * 1024);
        assertSource(state.source);
        const source = createHash('sha256');
        for await (const chunk of createReadStream(state.source.path)) source.update(chunk);
        check(source.digest('hex') === target.assetRevision);
        const srt = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(contents);
        const cueCount = srt.split(/\r?\n[ \t]*\r?\n/).filter(block => block.trim()).length;
        check(cueCount > 0 && cueCount <= 10000);
        assertSource(state.source);
        assertCurrent();
        return enqueue(job, approval, { srt,
            byteLength: contents.length, sha256: hash(contents), cueCount });
    }

    function queueDecision(job, approval) {
        check(['not_required','withdraw','restore'].includes(approval.decision));
        return enqueue(job, approval, {});
    }

    function status(id) {
        const row = db.prepare('SELECT id,state,attempts,due,version,receipt FROM delivery WHERE id=?').get(id);
        check(row);
        const receipt = JSON.parse(row.receipt);
        if (row.state === 'superseded' && receipt) {
            const latest = db.prepare(`SELECT receipt FROM delivery WHERE scope=(SELECT scope FROM delivery WHERE id=?)
                AND receipt IS NOT NULL AND json_extract(receipt,'$.catalogVersion')=version
                ORDER BY version DESC LIMIT 1`).get(id);
            const head = JSON.parse(latest.receipt);
            Object.assign(receipt, { state:'superseded', activeRevision:head.activeRevision,
                catalogVersion:head.catalogVersion });
        }
        return { ...row, receipt };
    }

    function confirm(row, answer) {
        const request = JSON.parse(row.payload);
        check(answer.operationId === row.id && answer.fingerprint === row.fingerprint &&
            answer.decision === request.decision && Number.isSafeInteger(answer.catalogVersion) &&
            Number.isSafeInteger(answer.version) && answer.catalogVersion >= answer.version &&
            typeof answer.revision === 'string' && typeof answer.activeRevision === 'string');
        for (const key of ['editionId','audioTrackId','assetRevision','audioIndex','durationMs','timeBase','language',
            'purpose','schemaVersion','rulesVersion','format'])
            check(request[key] === answer[key]);
        if (request.decision === 'publish') check(answer.sha256 === request.sha256 && answer.cueCount === request.cueCount);
        const active = answer.activeRevision === answer.revision;
        if (active) {
            check(answer.state === 'active' && answer.catalogVersion === answer.version &&
                Number.isFinite(Date.parse(answer.verifiedAt)));
            if (['publish','restore'].includes(request.decision)) {
                check(typeof answer.vtt === 'string' && answer.vtt.startsWith('WEBVTT\n\n') &&
                    hash(answer.vtt) === answer.vttHash && answer.cueCount > 0);
                if (request.decision === 'publish') check(answer.vtt === expectedVtt(request.srt));
                else check(answer.sha256 === request.restoreSha256 && answer.vttHash === request.restoreVttHash);
            } else check(answer.vtt === null && answer.cueCount === 0);
        } else check(answer.state === 'superseded' && answer.catalogVersion > answer.version);
        const { vtt, ...receipt } = answer;
        atomic(db, () => {
            const highest = db.prepare('SELECT max(version) v FROM delivery WHERE scope=?').get(row.scope).v;
            const version = Math.max(highest, answer.catalogVersion);
            db.prepare("UPDATE delivery SET state='superseded' WHERE scope=? AND state='verified' AND version<?")
                .run(row.scope, version);
            db.prepare('UPDATE delivery SET state=?,version=?,receipt=?,due=0 WHERE id=?')
                .run(active && version === answer.version ? 'verified' : 'superseded',
                    version, JSON.stringify(receipt), row.id);
        });
    }

    function boundDelivery(id, job, decision, evidence) {
        const row = db.prepare('SELECT * FROM delivery WHERE id=?').get(id);
        check(row && row.scope === hash(canonical(targetOf(job))) && hash(row.payload) === row.fingerprint);
        const request = JSON.parse(row.payload);
        check(request.operationId === id);
        if (evidence !== undefined || decision !== undefined) {
            check(validHash(evidence) && request.approvedRevision === evidence && request.decision === decision &&
                request.expectedPreviousRevision === job.expectedPreviousRevision);
        }
        return row;
    }

    // Ein Statusabgleich darf auch nach einer Rücksicherung niemals eine neue Veröffentlichung auslösen.
    async function recheck(id, base, job, decision, evidence, signal, changedHead = false) {
        check(/^http:\/\/127\.0\.0\.1:\d+$/.test(base) && job.reader && !running.has(id) && !dispatching.has(id));
        const row = boundDelivery(id,job,decision,evidence);
        running.add(id);
        try {
            const timeout = AbortSignal.timeout(8000);
            const response = await fetch(base + '/v1/subtitle-revisions/' + id, {
                method:'GET', redirect:'error', signal:signal ? AbortSignal.any([signal,timeout]) : timeout,
                headers:{authorization:'Bearer ' + job.reader}
            });
            if (!response.ok) {
                if (response.status === 404 && (await response.json()).error === 'operation_unknown') {
                    if (changedHead && row.state === 'pending') {
                        db.prepare("UPDATE delivery SET state='review' WHERE id=? AND state='pending'").run(id);
                        return status(id);
                    }
                    throw Object.assign(new Error('Unbekannter Vorgang.'),{code:'operation_unknown'});
                }
                await response.body?.cancel();
                if (response.status >= 500 || [408,429].includes(response.status))
                    throw Object.assign(new Error('Empfänger nicht bereit.'),{code:'server_unavailable'});
                throw new Error('Lesebestätigung fehlt.');
            }
            const proof = await response.json();
            signal?.throwIfAborted();
            const latest = db.prepare('SELECT max(version) v FROM delivery WHERE scope=?').get(row.scope).v;
            check(proof.catalogVersion >= latest);
            confirm(row,proof);
            return status(id);
        } finally { running.delete(id); }
    }

    async function transfer(id, base, job, manual) {
        check(/^http:\/\/127\.0\.0\.1:\d+$/.test(base) && !running.has(id) && job.reader && job.writer);
        const row = boundDelivery(id,job);
        if (!manual && row.state !== 'pending') return status(id);
        if (!manual && row.attempts >= 6) {
            db.prepare("UPDATE delivery SET state='review' WHERE id=?").run(id);
            return status(id);
        }
        if (!manual && row.due > Date.now()) return status(id);
        const endpoint = base + '/v1/subtitle-revisions';
        const send = async read => fetch(read ? endpoint + '/' + id : endpoint, {
            method: read ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
            headers: { authorization: 'Bearer ' + (read ? job.reader : job.writer), 'content-type': 'application/json' },
            body: read ? undefined : row.payload
        });
        const attempts = row.attempts + 1;
        const due = Date.now() + Math.min(300000, 1000 * 2 ** Math.min(8, attempts - 1)) + Math.floor(Math.random() * 500);
        db.prepare('UPDATE delivery SET attempts=?,due=? WHERE id=?').run(attempts, due, id);
        running.add(id);
        let failure = 'pending';
        try {
            // Nach unklarer Bestätigung zuerst den früheren Beleg prüfen.
            let proof = row.attempts || row.receipt ? await send(true) : null;
            if (proof?.status === 404) {
                if ((await proof.json()).error !== 'operation_unknown' || row.receipt) throw new Error();
                proof = null;
            }
            if (!proof) {
                const sent = await send(false);
                await sent.body?.cancel();
                if ([400,403,409,413,422].includes(sent.status)) failure = 'review';
                if (!sent.ok) throw new Error();
                proof = await send(true);
            }
            if (!proof.ok) { await proof.body?.cancel(); throw new Error(); }
            confirm(row, await proof.json());
        } catch {
            db.prepare('UPDATE delivery SET state=? WHERE id=?').run(attempts >= 6 ? 'review' : failure, id);
        } finally { running.delete(id); }
        return status(id);
    }

    async function once(id, base, job, manual) {
        check(!dispatching.has(id));
        return transfer(id, base, job, manual);
    }
    async function dispatch(ids, base, job, signal) {
        check(ids.every(id => !dispatching.has(id) && !running.has(id)));
        for (const id of ids) dispatching.add(id);
        try {
            while (!signal?.aborted) {
                const next = ids.map(status).filter(row => row.state === 'pending')
                    .sort((a,b) => a.due - b.due)[0];
                if (!next) break;
                const wait = next.due - Date.now();
                if (wait <= 0 || next.attempts >= 6) {
                    await transfer(next.id, base, job, false);
                    continue;
                }
                try { await delay(Math.min(wait,300000), undefined, {signal}); }
                catch (error) { if (!signal?.aborted) throw error; }
            }
            return ids.map(status);
        } finally { for (const id of ids) dispatching.delete(id); }
    }
    // Rückwechsel haben keinen eigenen redaktionellen Entwurf. Die signierte Outbox-Zeile
    // ist ihr dauerhafter Auftrag. Keine fremden ausstehenden Veröffentlichungen mitnehmen.
    function restores() {
        return db.prepare(`SELECT id,state,json_extract(payload,'$.editionId') AS editionId,
            json_extract(payload,'$.expectedPreviousRevision') AS previous,
            json_extract(payload,'$.restoreRevision') AS restoreRevision
            FROM delivery WHERE state IN ('pending','review') AND json_extract(payload,'$.decision')='restore'
            ORDER BY due,rowid`).all();
    }
    async function resumeRestore(id,base,job,signal,singleAttempt = false) {
        const row = boundDelivery(id,job);
        const request = JSON.parse(row.payload);
        check(request.decision === 'restore' && row.state === 'pending');
        if (job.expectedPreviousRevision !== request.expectedPreviousRevision) {
            // Ein anderer Kopf kann gerade die eigene erfolgreich verbuchte Änderung sein.
            const original = {...job,expectedPreviousRevision:request.expectedPreviousRevision};
            return recheck(id,base,original,'restore',request.approvedRevision,signal,true);
        }
        if (singleAttempt) return signal?.aborted ? status(id) : once(id,base,job,false);
        const [result] = await dispatch([id],base,job,signal);
        return result;
    }
    return {
        queueApproved, queueDecision, status, recheck, restores, resumeRestore,
        assertBinding(id, job, decision, evidence) { boundDelivery(id,job,decision,evidence); },
        deliver: (id, base, job) => once(id, base, job, false),
        retry: (id, base, job) => once(id, base, job, true),
        async release(folder, job, approval, base, signal) {
            const id = await queueApproved(folder, job, approval);
            const [result] = await dispatch([id], base, job, signal);
            return result;
        },
        async resume(base, job, signal) {
            const scope = hash(canonical(targetOf(job)));
            const ready = db.prepare("SELECT id FROM delivery WHERE scope=? AND state='pending' ORDER BY due,rowid LIMIT 8")
                .all(scope);
            const ids = ready.map(row => row.id).filter(id => !running.has(id) && !dispatching.has(id));
            return dispatch(ids, base, job, signal);
        },
        close() { check(!running.size && !dispatching.size); db.close(); }
    };
}
