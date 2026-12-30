import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, realpathSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, join, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { editorialApproval } from '../subtitle-queue.mjs';
import { check, digest, interval, validHash } from './scene-evidence.mjs';
import { regular, snapshot, sourceHash, render, stageEdition } from './studio-source.mjs';
import { studioDraft, displayLimit } from './studio-audio.mjs';
import { dialogDraft, dialogVersion } from './studio-dialog.mjs';
import { switchCandidates, turnsDraft, turnsVersion } from './studio-turns.mjs';
import { readActivity } from './studio-activity.mjs';
import { checkModelReceipt, isModelVerifier, localMetadata, receiptScope, simulatedModel } from './studio-provenance.mjs';

const schema = 0x53545531;
const generators = new Map([['baseline',studioDraft], [dialogVersion,dialogDraft], [turnsVersion,turnsDraft]]);
const phases = {
    ready:'Ton und Sprachhinweise des abgeschlossenen Laufs prüfen.',
    analyzing:'Sprachaktivität und Zeitgrenzen werden geprüft.',
    paused:'Erneut starten. Im Hintergrund auslaufende Schritte können nichts mehr übernehmen.',
    failed:'Tonprüfung fehlgeschlagen. Quelle und lokale Werkzeuge prüfen und erneut starten.',
    review:'Auffällige Stellen zuerst gegenhören. Anschließend die übrigen Vorschläge prüfen.',
    checked:'Die gesamte Fassung prüfen und ausdrücklich bestätigen.',
    approved:'Redaktion bestätigt. Zielbindung und Lesebestätigung stehen aus.',
    sending:'Übergabe offen. Die Lesebestätigung steht noch aus.',
    verified:'Zuletzt bestätigt. Der aktuelle Stand beim Empfänger kann inzwischen abweichen.',
    stale:'Quelle oder Prüfstand nicht mehr identisch verfügbar. Nach Wiederherstellung denselben Analyseordner erneut öffnen.',
    cancelled:'Auftrag abgebrochen. Zum Fortsetzen denselben Analyseordner erneut öffnen.',
    deliveryReview:'Versand prüfen. Keine aktuelle Zustellung bestätigt.',
};
const lost = 'Zwischenzeitlich geändert. Bitte aktualisieren.';
function ensure(ok, message = lost) {
    if (!ok) throw new StudioError(message);
}
export class StudioError extends Error {}

function create(base) {
    const stage = mkdtempSync(base + '.new-');
    const db = new DatabaseSync(join(stage, 'studio.sqlite'));
    try {
        db.exec('PRAGMA synchronous=FULL; BEGIN IMMEDIATE; PRAGMA application_id=' + schema + ';' +
            'CREATE TABLE jobs (id TEXT PRIMARY KEY, version INTEGER NOT NULL, state TEXT NOT NULL, checksum TEXT NOT NULL) STRICT;' +
            'CREATE TABLE history (id TEXT, version INTEGER, phase TEXT, checksum TEXT, PRIMARY KEY(id, version)) STRICT; COMMIT;');
    } finally { db.close(); }
    renameSync(stage, base);
}

// A process-bound SQLite lock survives neither exit nor a crash. A stale
// PID alone must not prevent recovery. The main database stays writable.
function lease(base, id) {
    check(/^[0-9a-f]{64}$/.test(id));
    const file = join(base, id + '.lease');
    if (existsSync(file)) regular(file);
    const lock = new DatabaseSync(file, {timeout:0});
    try { lock.exec('BEGIN EXCLUSIVE'); }
    catch (e) {
        lock.close();
        if (e.errcode === 5) return null;
        throw e;
    }
    return () => lock.close();
}

function modelOrigin(job) {
    if (job.simulated) return 'simulated';
    const proof = job.modelEvidence;
    if (proof?.schema === 'studio-translation-v1') return 'local';
    if (proof?.schema === 'pilot-fixture') return 'pilot';
    return 'unverified';
}
function publicState(job) {
    const { id, version, title, phase, rows, simulated, stream } = job;
    const origin = modelOrigin(job);
    const provenance = ['local','pilot'].includes(origin) ? 'verified' : origin;
    const total = rows.filter(r => r.requiresDecision).length;
    const done = rows.filter(r => r.requiresDecision && r.reviewed).length;
    const detail = phase !== 'checked' ? phases[phase] : simulated ? 'Übersetzung simuliert. Keine Freigabe möglich.' :
        provenance !== 'verified' ? 'Nachweis der lokalen Modellantwort fehlt. Freigabe gesperrt.' : phases.checked;
    return { id, version, title, phase, rows, simulated, provenance, modelOrigin:origin,
        ...(['review','checked'].includes(phase) && {switchCandidates:switchCandidates(rows)}),
        editedTranslations:job.modelEvidence?.editedTranslations ?? null, stream, label:'Ton ' + stream + ' · ' + id.slice(0,10),
        done, total, detail };
}

export function prepareRows(review, durationMs) {
    return review.map((r,i) => {
        const include = r.status === 'foreign';
        const unclearGerman = r.status === 'german' &&
            [r.language, r.sourceLanguage ?? 'de', r.otherLanguage ?? 'de'].some(code => !/^(de|deu|ger)(-|$)/i.test(code));
        const reason = r.reason || (unclearGerman ? 'Deutsche Einstufung ohne eindeutige Sprachhinweise. Gegenhören.' :
            r.mixedAudio || r.conflict || r.timingUnclear ? 'Unklare Sprach- oder Zeitgrenze. Gegenhören.' : '');
        const flagged = !!reason || ['unclear','overlap'].includes(r.status);
        const requiresDecision = flagged || include;
        return { id:r.id, original:r.original, de:r.de, start:r.start, end:include ? displayLimit(review,i,durationMs) : r.end,
            speechStart:r.detectedStart ?? r.start, speechEnd:r.end, reason, flagged,
            requiresDecision, reviewed:!requiresDecision, include };
    });
}

// One durable transaction per visible transition. A version is also the
// fencing token for asynchronous work. No I/O while holding a write lock.
export function openStudio(base, observe = readActivity, { draftVersion = turnsVersion } = {}) {
    check(generators.has(draftVersion));
    if (!existsSync(base)) create(base);
    regular(base, true);
    const temporary = realpathSync.native(tmpdir()) + sep;
    const db = new DatabaseSync(regular(join(base, 'studio.sqlite')), {timeout:3000});
    try {
        db.exec('PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
        check(db.prepare('PRAGMA application_id').get().application_id === schema &&
            db.prepare('PRAGMA quick_check').get().quick_check === 'ok');
    } catch (e) { db.close(); throw e; }

    function get(id) {
        const record = db.prepare('SELECT * FROM jobs WHERE id=?').get(id);
        ensure(record, 'Auftrag nicht gefunden.');
        const job = JSON.parse(record.state);
        check(job.id === id && job.version === record.version && digest(job) === record.checksum && Object.hasOwn(phases, job.phase));
        if (modelOrigin(job) === 'pilot') check(base.startsWith(temporary) && job.folder.startsWith(temporary));
        if (modelOrigin(job) === 'local') checkModelReceipt(job);
        return job;
    }
    function commit(job, phase, patch = {}) {
        const current = { ...job, ...patch, phase, version:job.version + 1 };
        const bytes = JSON.stringify(current), sum = digest(current);
        db.exec('BEGIN IMMEDIATE');
        try {
            // Older clients ignore draftVersion. Fence their final analysis
            // write even if the client was already open when this job arrived.
            if (job.version === 0 && current.draftVersion !== 'baseline') {
                db.exec(`CREATE TRIGGER IF NOT EXISTS require_dialog_analysis_v2
                    BEFORE UPDATE OF state ON jobs
                    WHEN json_extract(OLD.state,'$.draftVersion') IN ('dialog-v1','dialog-v2')
                    AND json_extract(OLD.state,'$.phase') = 'analyzing'
                    AND json_extract(NEW.state,'$.phase') IN ('review','checked')
                    AND (json_extract(NEW.state,'$.analyzedVersion') IS NOT json_extract(OLD.state,'$.draftVersion')
                        OR json_extract(NEW.state,'$.draftVersion') IS NOT json_extract(OLD.state,'$.draftVersion'))
                    BEGIN SELECT RAISE(ABORT,'dialog analysis required'); END;`);
            }
            const result = job.version === 0 ?
                db.prepare('INSERT INTO jobs VALUES(?,?,?,?)').run(job.id, 1, bytes, sum) :
                db.prepare('UPDATE jobs SET version=?,state=?,checksum=? WHERE id=? AND version=?')
                    .run(current.version, bytes, sum, job.id, job.version);
            ensure(result.changes === 1);
            db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(job.id, current.version, phase, sum);
            db.exec('COMMIT');
        } catch (e) {
            if (db.isTransaction) db.exec('ROLLBACK');
            throw e;
        }
        return current;
    }
    function list() {
        return db.prepare('SELECT id FROM jobs ORDER BY rowid DESC').all().map(({id}) => {
            let job = get(id);
            if (job.phase === 'analyzing') {
                const release = lease(base, id);
                if (release) {
                    try { job = commit(job, 'paused'); }
                    finally { release(); }
                }
            }
            return publicState(job);
        });
    }
    function expect(cmd, allowed) {
        const job = get(cmd.id);
        ensure(job.version === cmd.version && allowed.includes(job.phase));
        return job;
    }
    async function importRun(folder) {
        const first = snapshot(folder);
        const asset = await sourceHash(first.source);
        check(first.hash === snapshot(folder).hash);
        const id = digest([asset, first.hash]);
        if (db.prepare('SELECT id FROM jobs WHERE id=?').get(id)) {
            const old = get(id);
            if (!['stale','cancelled'].includes(old.phase)) return old;
            ensure(old.folder === folder && old.restorePhase);
            return commit(old,old.restorePhase,{restorePhase:null});
        }
        const { model, backend } = first.film;
        const pilot = model === 'local-fixture' && observe !== readActivity && base.startsWith(temporary) &&
            folder.startsWith(temporary) && first.source.path.startsWith(temporary);
        const simulated = !['ollama','llama.cpp'].includes(backend) || (!pilot && simulatedModel(model)) ||
            !localMetadata(first.film) || !localMetadata(first.rows);
        return commit({ id, folder, version:0, rows:[], asset, manifest:first.hash,
            draftVersion:pilot ? 'baseline' : draftVersion,
            title:basename(first.source.path), simulated, durationMs:first.source.durationMs,
            stream:first.source.audioStreamIndex }, 'ready');
    }
    function checkpoint(job) {
        ensure(db.prepare('SELECT version FROM jobs WHERE id=?').get(job.id)?.version === job.version);
    }
    async function current(job) {
        try {
            const input = snapshot(job.folder);
            check(input.hash === job.manifest && await sourceHash(input.source, () => checkpoint(job)) === job.asset);
            checkpoint(job);
            check(snapshot(job.folder).hash === input.hash);
            return input;
        } catch (e) {
            checkpoint(job);
            commit(job, 'stale', {restorePhase:job.phase === 'analyzing' ? 'paused' : job.phase,
                ...(!job.edition && {modelEvidence:null})});
            throw new StudioError(phases.stale);
        }
    }
    async function analyze(cmd) {
        const job = commit(expect(cmd, ['ready','paused','failed']), 'analyzing');
        try {
            const input = await current(job);
            const frames = await observe(input.source, () => checkpoint(job));
            // An unversioned job predates the dialog checks. Do not silently
            // change its algorithm on resume or after a source reimport.
            const version = job.draftVersion ?? 'baseline';
            const generate = generators.get(version);
            check(generate);
            const draft = generate(input.rows, frames, job.durationMs);
            const rows = prepareRows(draft.rows, job.durationMs);
            await current(job);
            return commit(job, rows.some(r => !r.reviewed) ? 'review' : 'checked',
                { rows, activityHash:digest(frames), draftHash:digest(draft),
                    ...(version !== 'baseline' && {analyzedVersion:draft.version}) });
        } catch {
            const now = get(job.id);
            return now.version === job.version ? commit(job, 'failed') : now;
        }
    }
    function edit(cmd) {
        const job = expect(cmd, ['review','checked']);
        const row = job.rows.find(r => r.id === cmd.rowId);
        ensure(row);
        try {
            check(typeof cmd.include === 'boolean' && typeof cmd.de === 'string' && cmd.de.length <= 2048);
            interval(cmd, job.durationMs);
            Object.assign(row, { start:cmd.start, end:cmd.end, de:cmd.de.trim(), include:cmd.include,
                reviewed:true, requiresDecision:true });
            render(job.rows.filter(r => r.reviewed), job.durationMs);
        } catch {
            throw Object.assign(new StudioError('Zeiten, Überschneidungen und Text prüfen. Höchstens zwei Zeilen mit je 42 Zeichen.'),
                { validation:true });
        }
        // The separate, temporary MED demonstration has no inference claim.
        return commit(job, job.rows.every(r => r.reviewed) ? 'checked' : 'review',
            modelOrigin(job) === 'pilot' ? {} : {modelEvidence:null});
    }
    async function approve(cmd) {
        const job = expect(cmd, ['checked']);
        ensure(['local','pilot'].includes(modelOrigin(job)) && cmd.confirmed === true,
            'Eine belegte lokale Übersetzung und die ausdrückliche Bestätigung sind erforderlich.');
        const original = await current(job);
        const edition = stageEdition(base, original, job);
        await current(job);
        return commit(job, 'approved', { edition });
    }
    async function exclusive(cmd, run) {
        const release = lease(base, get(cmd.id).id);
        ensure(release, 'Ein vorheriger Schritt läuft noch aus. Bitte kurz warten.');
        try { return await run(); }
        finally { release(); }
    }
    async function execute(cmd) {
        let job;
        switch (cmd.action) {
        case 'import': job = await importRun(cmd.folder); break;
        case 'analyze': job = await exclusive(cmd, () => analyze(cmd)); break;
        case 'pause': job = commit(expect(cmd, ['analyzing']), 'paused'); break;
        case 'cancel': {
            const old = expect(cmd, ['ready','analyzing','paused','failed','review','checked']);
            job = commit(old, 'cancelled', {restorePhase:old.phase === 'analyzing' ? 'paused' : old.phase, modelEvidence:null});
            break;
        }
        case 'edit': job = edit(cmd); break;
        case 'approve': job = await exclusive(cmd, () => approve(cmd)); break;
        case 'list': break;
        default: throw new StudioError('Unbekannter Studioschritt.');
        }
        return { ok:true, selected:job?.id ?? null, jobs:list() };
    }
    function modelInput(job, {film,rows}) {
        ensure(!simulatedModel(film.model) && ['ollama','llama.cpp'].includes(film.backend) &&
            localMetadata(film) && localMetadata(rows));
        return Object.freeze({ assetRevision:job.asset, manifest:job.manifest, audioIndex:job.stream,
            model:film.model, backend:film.backend, id:job.id, version:job.version,
            activityHash:job.activityHash, draftHash:job.draftHash, reviewHash:digest(job.rows),
            editedTranslations:job.rows.filter((r,i) => r.de !== rows[i].de).length });
    }
    async function modelBinding(cmd) {
        const job = expect(cmd, ['review','checked']);
        ensure(modelOrigin(job) === 'unverified');
        return modelInput(job,await current(job));
    }
    function modelReceipt(cmd) {
        const job = expect(cmd, ['review','checked','approved','sending','deliveryReview','verified']);
        return modelOrigin(job) === 'local' ? {...job.modelEvidence} : null;
    }
    async function verifyModelRun(cmd, verify) {
        const job = expect(cmd, ['review','checked']);
        ensure(modelOrigin(job) === 'unverified' && typeof verify === 'function');
        const original = await current(job);
        const {film} = original;
        let evidence;
        if (isModelVerifier(verify)) {
            const input = modelInput(job,original);
            evidence = { ...verify(input,original.rows), reviewHash:input.reviewHash,
                editedTranslations:input.editedTranslations, version:job.version };
            evidence.scopeHash = receiptScope(job,evidence);
        } else {
            // Compatibility only for the isolated MED-1.2c.2 pilot with its
            // synthetic observer. A generic host callback cannot verify a run.
            ensure(localMetadata(film) && localMetadata(original.rows) && observe !== readActivity &&
                base.startsWith(temporary) && job.folder.startsWith(temporary) &&
                film.source.path.startsWith(temporary) && film.model === 'local-fixture' && film.backend === 'ollama');
            const input = Object.freeze({assetRevision:job.asset,manifest:job.manifest,audioIndex:job.stream,
                model:film.model,backend:film.backend});
            const proof = await verify(input);
            ensure(proof?.local === true && validHash(proof.responseHash) && validHash(proof.modelHash) &&
                proof.bindingHash === digest(input));
            evidence = {schema:'pilot-fixture',hash:digest(proof)};
        }
        await current(job);
        return publicState(commit(job, job.phase, {modelEvidence:evidence}));
    }

    // A trusted host must independently bind the exact edition and supply a
    // real MED capability. The local UI never accepts keys or endpoint data.
    function binding(cmd) {
        const job = expect(cmd, ['approved','sending','verified','deliveryReview']);
        return { decision:job.edition.decision, evidence:job.edition.evidence, assetRevision:job.asset,
            audioIndex:job.stream, durationMs:job.durationMs, manifest:job.manifest,
            operation:job.operation ?? null, receipt:job.receipt ?? null, scope:job.scope ?? null };
    }
    async function dispatch(cmd, { outbox, targetJob, approval, endpoint, signal, singleAttempt = false }) {
        let job = expect(cmd, ['approved','sending']);
        // A previous unsent approval with only the old hash is not a local
        // attestation. Do not rewrite or abandon an existing send operation.
        if (job.phase === 'approved') ensure(['local','pilot'].includes(modelOrigin(job)));
        const { target, expectedPreviousRevision } = targetJob;
        const scope = digest([Object.entries(target).sort(), expectedPreviousRevision]);
        ensure(target.assetRevision === job.asset && target.audioIndex === job.stream &&
            target.durationMs === job.durationMs && (!job.scope || job.scope === scope));
        if (!job.operation) {
            ensure(approval?.decision === job.edition.decision &&
                approval.expectedPreviousRevision === expectedPreviousRevision &&
                Object.entries(target).every(([key, value]) => approval[key] === value) &&
                approval.approvedRevision === job.edition.evidence);
        }
        await current(job);
        if (job.phase === 'approved') {
            ensure(approval?.decision === job.edition.decision);
            job = commit(job, 'sending', { scope });
        }
        const edition = job.edition;
        if (edition.decision === 'publish') {
            const proof = editorialApproval(regular(edition.folder, true));
            check(proof.receiptSha256 === edition.evidence);
            proof.assertCurrent();
        }
        if (!job.operation) {
            ensure(approval?.decision === edition.decision);
            // Recover a commit between the two databases by asking the
            // outbox for its existing operation under the same release key.
            const operation = edition.decision === 'publish' ?
                await outbox.queueApproved(edition.folder, targetJob, approval) : outbox.queueDecision(targetJob, approval);
            job = commit(job, 'sending', {operation});
        }
        let status = outbox.status(job.operation);
        while (status.state === 'pending' && !signal?.aborted) {
            if (status.due > Date.now()) {
                if (singleAttempt) break;
                try { await sleep(Math.min(300000, status.due-Date.now()), undefined, {signal}); }
                catch (e) { if (signal?.aborted) break; throw e; }
            }
            await current(job);
            if (signal?.aborted) break;
            status = await outbox.deliver(job.operation, endpoint, targetJob);
            if (singleAttempt) break;
        }
        if (status.state === 'pending') return publicState(job);
        await current(job);
        const receipt = status.receipt;
        const verified = status.state === 'verified' && receipt?.state === 'active' &&
            receipt.operationId === job.operation && receipt.decision === edition.decision &&
            receipt.assetRevision === job.asset && receipt.editionId === target.editionId &&
            receipt.audioTrackId === target.audioTrackId && receipt.activeRevision === receipt.revision &&
            (edition.decision !== 'publish' || receipt.sha256 === edition.sha256);
        return publicState(commit(job, verified ? 'verified' : 'deliveryReview',
            { receipt: verified ? {revision:receipt.revision, verifiedAt:receipt.verifiedAt} : null }));
    }
    return { execute, binding, modelBinding, modelReceipt, verifyModelRun,
        dispatch:(cmd, connection) => exclusive(cmd, () => dispatch(cmd, connection)),
        close:() => db.close() };
}
