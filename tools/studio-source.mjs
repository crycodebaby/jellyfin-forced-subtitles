import { createReadStream, lstatSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { assertSource, isComplete, editorialApproval } from '../subtitle-queue.mjs';
import { digest, sha256, indexById, check, interval, positive } from './scene-evidence.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const draft = 'Entwurf.de.forced.srt';
const basic = ['film.json', 'review.json', 'Transkript.txt', 'Pruefliste.tsv'];
const decode = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
export function regular(path, directory = false) {
    check(typeof path === 'string' && /^[a-z]:[\\/]/i.test(path) && !path.slice(2).includes(':') &&
        resolve(path) === path && realpathSync.native(path) === path);
    check(directory ? lstatSync(path).isDirectory() : lstatSync(path).isFile());
    return path;
}

export function snapshot(folder) {
    regular(folder, true);
    const bytes = name => readFileSync(regular(join(folder, name)));
    const manifest = bytes('completion.json');
    const { files } = decode(manifest);
    const names = Object.hasOwn(files, draft) ? [...basic, draft] : basic;
    check(Object.keys(files).length === names.length);
    const blobs = { 'completion.json': manifest };
    for (const name of names) {
        blobs[name] = bytes(name);
        check(sha256(blobs[name]) === files[name]);
    }
    const film = decode(blobs['film.json']);
    const { source } = film;
    regular(source.path);
    check(positive(source.durationMs) && source.durationMs <= 172800000 &&
        Number.isSafeInteger(source.audioStreamIndex) && source.audioStreamIndex >= 0);
    assertSource(source);
    const rows = decode(blobs['review.json']);
    check(indexById(rows).size > 0);
    for (const r of rows) {
        interval(r, source.durationMs);
        check(['foreign', 'unclear', 'overlap', 'german', 'music'].includes(r.status) &&
            typeof r.original === 'string' && typeof r.de === 'string');
    }
    check(!!blobs[draft] === rows.some(r => r.status === 'foreign'));
    check(isComplete(folder) && manifest.equals(bytes('completion.json')));
    return { film, source, rows, blobs, hash: sha256(manifest) };
}

export async function sourceHash(source, checkpoint = () => {}) {
    assertSource(source);
    const h = createHash('sha256');
    for await (const chunk of createReadStream(source.path, { highWaterMark: 4 * 1024 * 1024 })) {
        checkpoint();
        h.update(chunk);
    }
    assertSource(source);
    return h.digest('hex');
}

function stamp(ms) {
    return String(Math.floor(ms / 3600000)).padStart(2, '0') +
        new Date(ms).toISOString().slice(13, 23).replace('.', ',');
}

export function render(rows, durationMs) {
    let end = 0;
    return rows.filter(r => r.include).sort((a,b) => a.start - b.start).map((r, i) => {
        interval(r, durationMs);
        check(r.reviewed && r.start >= end && typeof r.de === 'string');
        const lines = r.de.replaceAll('\r\n', '\n').split('\n');
        check(lines.length <= 2 && lines.every(l => l.trim() && [...l].length <= 42 &&
            !/[<>\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u.test(l) &&
            !/\{\\|&(?:#|[a-z]\w*;)/iu.test(l)) && /[\p{L}\p{N}]/u.test(r.de));
        end = r.end;
        return [i+1, stamp(r.start) + ' --> ' + stamp(r.end), ...lines].join('\r\n');
    }).join('\r\n\r\n');
}

// The immutable workspace is private. A crash before the database commit
// leaves an unreferenced directory, never a release in the worker's folder.
export function stageEdition(base, original, job) {
    const { rows, durationMs } = job;
    check(rows.every(r => r.reviewed));
    const srt = render(rows, durationMs);
    const origin = job.modelEvidence?.schema === 'studio-translation-v1' ?
        { studioModelEvidence:digest(job.modelEvidence) } : {};
    if (!srt) return { decision:'not_required', evidence:digest([job.id, job.version, rows, ...Object.values(origin)]) };
    const folder = mkdtempSync(join(base, 'edition-'));
    const write = (name, value) => writeFileSync(join(folder, name), value, { flag:'wx', flush:true });
    for (const [name, content] of Object.entries(original.blobs)) write(name, content);
    write('Bearbeitet.de.forced.srt', srt);
    write('Freigabe.de.forced.srt', srt);
    const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', join(root, 'Test-FilmSubtitles.ps1'),
        '-SubtitleFile', join(folder, 'Freigabe.de.forced.srt'), '-FilmDurationSeconds', String(durationMs / 1000)],
        { windowsHide:true, timeout:60000 });
    check(result.status === 0);
    const reviewedIds = original.rows.filter(r => ['foreign','unclear','overlap'].includes(r.status)).map(r => r.id);
    write('Redaktion.json', JSON.stringify({ version:1, reviewedIds,
        filmSha256:sha256(original.blobs['film.json']), reviewSha256:sha256(original.blobs['review.json']),
        editedSha256:sha256(srt), approvedSha256:sha256(srt),
        finalBlockHashes:srt.split('\r\n\r\n').map(sha256), studioVersion:job.version, studioReview:digest(rows), ...origin }));
    const proof = editorialApproval(folder);
    check(proof.contents.equals(Buffer.from(srt)));
    return { decision:'publish', folder, evidence:proof.receiptSha256, sha256:sha256(srt) };
}
