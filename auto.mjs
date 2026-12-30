import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync,
    renameSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { dirname, join, parse, resolve } from 'node:path';
import { setImmediate as yieldTurn } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { isComplete } from './subtitle-queue.mjs';

const home = dirname(fileURLToPath(import.meta.url));
const dir = join(home, 'runs', 'auto');
const queue = join(home, 'runs', 'queue');
const status = join(dir, 'status.json');
const stop = status + '.stop';
const lock = join(dir, 'auto.lock');
const sha = data => createHash('sha256').update(data).digest('hex');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const send = data => console.log(JSON.stringify(data));
const excluded = /^(?:\.|\$|Windows$|WindowsApps$|Program Files(?: \(x86\))?$|Users$|ProgramData$|Recovery$|System Volume Information$|AppData$|PerfLogs$|node_modules$|Config\.Msi$|extras?$|trailers?$|samples?$|featurettes?$|behind[- ]the[- ]scenes$|deleted[- ]scenes$|interviews?$|scenes$|shorts$|other$|bonus$)/i;
const done = new Set(['Zur Prüfung', 'Keine Vorschläge', 'Eingespielt']);
const skipped = new Set(['Vorhandene deutsche Spur', 'Übersprungen']);
const active = new Set(['Film prüfen', 'Whisper analysiert', 'Spracherkennung gegenprüfen',
    'Deutsch vorbereiten', 'Bedeutung prüfen', 'Ergebnis speichern']);
const extensions = new Set(['mkv', 'mp4', 'm4v', 'avi', 'mov', 'wmv', 'webm', 'ts', 'm2ts', 'mpg', 'mpeg']);
const collator = new Intl.Collator('de', { numeric: true });
const snapshots = new Map();
const reject = (item, error) => Object.assign(item, { phase: 'Prüfung nötig', error, folder: '' });

// Antivirus and the monitor can hold a Windows handle briefly. Never remove the
// previous valid snapshot to make room for a new one.
const waitBuffer = new Int32Array(new SharedArrayBuffer(4));
const locked = error => ['EPERM', 'EBUSY', 'EACCES'].includes(error?.code);
function withDiskRetry(action) {
    for (let retry = 0; ; retry++) {
        try { return action(); }
        catch (e) {
            if (retry >= 9 || !locked(e)) throw e;
            Atomics.wait(waitBuffer, 0, 0, Math.min(500, 10 * 2 ** retry));
        }
    }
}
function save(file, value, required = true) {
    const tmp = file + '.' + randomUUID() + '.tmp';
    try {
        writeFileSync(tmp, JSON.stringify(value), { flag: 'wx', flush: true });
        if (required) withDiskRetry(() => renameSync(tmp, file));
        else renameSync(tmp, file);
    } finally {
        try { rmSync(tmp, { force: true }); }
        catch (e) { console.warn('Temporäre Datei konnte nicht entfernt werden:', e.message); }
    }
}

function alive(file) {
    let pid;
    try { pid = Number(readFileSync(file, 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return false; throw e; }
    if (!Number.isSafeInteger(pid) || pid <= 0) return false;
    try { process.kill(pid, 0); return true; }
    catch (e) { if (e.code !== 'ESRCH') throw e; return false; }
}

function requestStop(file) {
    try { writeFileSync(file, '', { flag: 'wx' }); }
    catch (error) {
        if (error.code !== 'EEXIST' || !lstatSync(file).isFile()) throw error;
    }
}

// A PID can be reused after a crash. Only a live owner of the run's pipe
// can confirm its identity and create the stop marker.
const pipeName = () => '\\\\.\\pipe\\jfs-auto-' + sha(realpathSync.native(dir).toLowerCase());
function controlServer(state) {
    return createServer(socket => {
        socket.on('error', () => socket.destroy());
        socket.setTimeout(5000, () => socket.destroy());
        let command = '';
        socket.setEncoding('utf8').on('data', chunk => {
            command += chunk;
            if (command.length > 64) return socket.destroy();
            if (!command.endsWith('\n')) return;
            socket.pause();
            if (state.running && command === 'stop ' + state.runId + '\n') {
                try { requestStop(stop); }
                catch { return socket.end('error'); }
            } else if (command !== 'status\n') return socket.end('stale');
            socket.end(state.runId);
        });
    });
}

async function contactOwner(command) {
    const socket = createConnection(pipeName());
    socket.setTimeout(5000, () => socket.destroy(new Error('Automatik antwortet nicht.')));
    try {
        socket.write(command + '\n');
        let reply = '';
        for await (const chunk of socket) reply += chunk.toString('utf8');
        return reply;
    } catch (e) {
        if (['ENOENT', 'ECONNREFUSED', 'ECONNRESET'].includes(e.code)) return '';
        throw e;
    } finally { socket.destroy(); }
}

function localFolder(input) {
    if (!/^[a-z]:[\\/]/i.test(input)) throw new Error('Absoluten lokalen Ordner mit Laufwerksbuchstaben wählen.');
    const path = resolve(input);
    if (!lstatSync(path).isDirectory() || realpathSync.native(path).toLowerCase() !== path.toLowerCase()) {
        throw new Error('Nur echte lokale Ordner ohne Verknüpfungen verwenden.');
    }
    return path;
}

function checkDisk() {
    const min = Number(process.env.JFS_MIN_FREE_GB || 2);
    if (!Number.isFinite(min) || min < 1) throw new Error('JFS_MIN_FREE_GB muss mindestens 1 sein.');
    const fs = statfsSync(dir);
    if (fs.bavail * fs.bsize < min * 2 ** 30) throw new Error('Zu wenig freier Speicher für die weitere Analyse.');
}

function summary(state) {
    state.total = state.items.length;
    state.completed = state.failed = state.skipped = state.reviewCount = 0;
    state.current = null;
    for (const item of state.items) {
        if (done.has(item.phase)) {
            state.completed++;
            if (item.phase === 'Zur Prüfung') state.reviewCount++;
        }
        else if (skipped.has(item.phase)) state.skipped++;
        else if (item.phase === 'Prüfung nötig') state.failed++;
        else if (active.has(item.phase)) {
            if (state.running) state.current = { path: item.path, phase: item.phase, percent: item.percent };
            else item.phase = 'Unterbrochen';
        }
    }
    state.pending = state.total - state.completed - state.failed - state.skipped;
    state.stopRequested = state.running && existsSync(stop);
    return state;
}

let pendingStatus = false;
function persist(state, required = true) {
    state.updatedUtc = new Date().toISOString();
    try {
        save(status, summary(state), required);
        pendingStatus = false;
    } catch (e) {
        if (required || !locked(e)) throw e;
        if (!pendingStatus) console.warn('Anzeige verzögert. Verarbeitung läuft weiter.', e.code);
        pendingStatus = true;
    }
}

function existingSubtitle(path, item) {
    const target = join(dirname(path), parse(path).name + '.de.forced.srt');
    const sidecar = lstatSync(target, { throwIfNoEntry: false });
    if (!sidecar) return false;
    if (!sidecar.isFile() || !sidecar.size || (sidecar.size <= 65536 && !readFileSync(target, 'utf8').trim())) {
        return reject(item, 'Vorhandene Untertiteldatei ist leer oder keine reguläre Datei.');
    }
    return Object.assign(item, { phase: 'Vorhandene deutsche Spur', percent: 100 });
}

function cachedItem(path, ledger) {
    const item = { path, phase: 'Wartet', percent: 0, folder: '', error: '', transcribed: false, lines: 0, drafts: 0, unclear: 0 };
    const key = path.toLowerCase();
    const file = lstatSync(path);
    if (!file.isFile()) throw new Error('Keine reguläre Datei.');
    snapshots.set(path, file);
    const matches = saved => saved.size === file.size && saved.mtimeMs === file.mtimeMs
        && (saved.dev === undefined || saved.dev === file.dev) && (saved.ino === undefined || saved.ino === file.ino);
    const marker = join(queue, 'excluded', sha(key) + '.json');
    if (existsSync(marker) && matches(read(marker))) return { ...item, phase: 'Übersprungen', percent: 100 };
    if (existingSubtitle(path, item)) return item;

    // A ledger row alone is insufficient after a crash, source replacement or manual cache cleanup.
    const previous = ledger[key];
    // Let untouched films and interrupted work through before retrying failures.
    if (previous?.phase === 'Prüfung nötig') item.retryLast = true;
    const folder = previous?.folder;
    if (done.has(previous?.phase) && typeof folder === 'string' && dirname(folder) === queue && existsSync(folder)
        && !lstatSync(folder).isSymbolicLink() && isComplete(folder)) {
        const { source, model, backend } = read(join(folder, 'film.json'));
        if (source.path === path && matches(source) && model === (process.env.JFS_TRANSLATION_MODEL || 'qwen3.5:9b-q8_0')
            && (backend ?? 'ollama') === (process.env.JFS_LLAMA_PORT ? 'llama.cpp' : 'ollama')) {
            // Ledger counters can be stale if a crash happened between saving
            // the verified review and recording the film.
            const review = read(join(folder, 'review.json'));
            if (!Array.isArray(review)) return item;
            const drafts = review.filter(row => row.status === 'foreign').length;
            const music = review.filter(row => row.status === 'music').length;
            const unclear = review.filter(row => ['unclear', 'overlap'].includes(row.status)).length;
            return { ...item, folder, drafts, unclear, music, lines: review.length, transcribed: true,
                phase: drafts || unclear || music ? 'Zur Prüfung' : 'Keine Vorschläge', percent: 100 };
        }
    }
    return item;
}

async function scan(state, preview) {
    const journal = join(queue, 'library-ledger.json');
    const ledger = existsSync(journal) ? read(journal) : {};
    if (!ledger || Array.isArray(ledger) || typeof ledger !== 'object') throw new Error('Ungültiges Filmprotokoll.');
    const folders = [state.root];
    const issues = (path, error) => {
        state.issueCount++;
        if (state.issues.length < 100) state.issues.push({ path, error: error.message });
    };
    let updated = performance.now();
    async function checkpoint() {
        await yieldTurn();
        if (preview) return false;
        if (existsSync(stop)) return true;
        if (performance.now() - updated >= 1500) {
            persist(state, false);
            updated = performance.now();
        }
        return false;
    }
    while (folders.length) {
        if (!preview && existsSync(stop)) return;
        if (++state.scannedFolders % 16 === 0 && await checkpoint()) return;
        const folder = folders.pop();
        let files;
        try {
            localFolder(folder);
            files = readdirSync(folder, { withFileTypes: true });
        } catch (e) { issues(folder, e); continue; }
        for (const entry of files) {
            if (++state.scannedEntries % 16 === 0 && await checkpoint()) return;
            const path = join(folder, entry.name);
            if (entry.isSymbolicLink() || entry.name.startsWith('.') || path.toLowerCase() === home.toLowerCase()) continue;
            if (entry.isDirectory() && !excluded.test(entry.name)) folders.push(path);
            if (!entry.isFile() || !extensions.has(parse(path).ext.slice(1).toLowerCase())
                || /(?:^|[ ._-])(?:trailer|sample|featurette|bonus|preview)$/i.test(parse(path).name)) continue;
            try { state.items.push(cachedItem(path, ledger)); }
            catch (e) { state.items.push(reject({ path, percent: 0 }, e.message)); }
        }
    }
    state.items.sort((a, b) => collator.compare(a.path, b.path));
    const targets = new Map();
    for (const item of state.items) {
        const key = join(dirname(item.path), parse(item.path).name).toLowerCase();
        const other = targets.get(key);
        if (other) {
            const reason = 'Mehrere Videos haben denselben Zieldateinamen. Bitte eindeutig benennen.';
            reject(item, reason);
            reject(other, reason);
        }
        targets.set(key, item);
    }
    state.scanComplete = true;
    summary(state);
}

async function worker(args, poll) {
    const child = spawn(process.execPath, args, { cwd: home, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, JFS_AUTO_PARENT_PID: String(process.pid) } });
    let stderr = '', failure;
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-2048); });
    const timer = poll && setInterval(() => {
        try { poll(); }
        catch (e) {
            failure ??= e;
            try { requestStop(stop); } catch { /* Full disk. Report when the worker exits. */ }
        }
    }, 1000);
    try {
        const [code] = await once(child, 'close');
        if (failure) throw failure;
        return { code, error: stderr.trim() || 'Arbeitsprozess unerwartet beendet.' };
    } finally { clearInterval(timer); }
}

async function batch(state, items) {
    checkDisk();
    items = items.filter(item => {
        try {
            localFolder(dirname(item.path));
            const before = snapshots.get(item.path);
            const now = lstatSync(item.path);
            if (!now.isFile() || before.size !== now.size || before.mtimeMs !== now.mtimeMs
                || before.dev !== now.dev || before.ino !== now.ino) {
                reject(item, 'Film wurde seit der Suche verändert.');
                return false;
            }
            // A second cut or a new subtitle may appear hours after scanning.
            const { dir: folder, name, ext } = parse(item.path);
            for (const candidate of extensions) {
                if (ext.toLowerCase() !== '.' + candidate && existsSync(join(folder, name + '.' + candidate))) {
                    reject(item, 'Mehrere Videos haben denselben Zieldateinamen. Bitte eindeutig benennen.');
                    return false;
                }
            }
            return !existingSubtitle(item.path, item);
        } catch (e) { reject(item, e.message); }
        return false;
    });
    if (!items.length) { persist(state); return; }
    const input = join(dir, 'batch.json');
    const output = join(dir, 'batch-status.json');
    const pause = output + '.stop';
    withDiskRetry(() => rmSync(output, { force: true }));
    withDiskRetry(() => rmSync(pause, { force: true }));
    if (existsSync(stop)) return;
    save(input, items.map(({ path }) => ({ path, skipExisting: true })));
    let last = '', lastWrite = 0;
    function sync(final = false) {
        if (existsSync(stop) && !existsSync(pause)) {
            requestStop(pause);
            persist(state);
        }
        if (!existsSync(output)) return;
        let data;
        try { data = final ? withDiskRetry(() => read(output)) : read(output); }
        catch (e) {
            if (!final && locked(e)) return;
            throw e;
        }
        if (!Array.isArray(data?.items) || data.items.length !== items.length ||
            typeof data.running !== 'boolean' || typeof data.stopped !== 'boolean' ||
            data.items.some((x, i) => x?.path !== items[i].path ||
                !(active.has(x.phase) || done.has(x.phase) || skipped.has(x.phase) ||
                    ['Wartet', 'Unterbrochen', 'Prüfung nötig'].includes(x.phase)) ||
                (x.percent !== undefined && (!Number.isFinite(x.percent) || x.percent < 0 || x.percent > 100)))) {
            throw new Error('Status passt nicht zur aktiven Warteschlange.');
        }
        const snapshot = JSON.stringify(data.items);
        if (last !== snapshot || pendingStatus || final) {
            // Phase changes are immediate. Limit full-library writes for pure
            // percentage updates during long films.
            if (!final && performance.now() - lastWrite < 4000 && last &&
                data.items.every((v, i) => items[i].phase === v.phase)) return data;
            last = snapshot;
            data.items.forEach((v, i) => Object.assign(items[i], v));
            persist(state, final);
            lastWrite = performance.now();
        }
        return data;
    }
    const result = await worker(['subtitle-queue.mjs', 'analyze', input, output], sync);
    const report = sync(true);
    if (!report || report.running !== false || (!report.stopped && items.some(i => !done.has(i.phase) &&
        !skipped.has(i.phase) && i.phase !== 'Prüfung nötig'))) throw new Error(report?.error || result.error);
    if (report.stopped) requestStop(stop);
    else if ((report.error || result.code !== 0) && !items.some(i => i.phase === 'Prüfung nötig')) {
        throw new Error(report.error || result.error);
    }
}

async function run(input, preview, retryFirst = false) {
    const state = { root: localFolder(input), running: !preview, stopped: false, error: '', phase: preview ? 'Vorschau' : 'Suche',
        items: [], issueCount: 0, issues: [], startedUtc: new Date().toISOString(), scannedFolders: 0,
        scannedEntries: 0, scanComplete: false, ownerPid: process.pid, runId: randomUUID() };
    for (const path of [dirname(dir), dir, queue]) {
        if (existsSync(path)) localFolder(path);
    }
    if (preview) { await scan(state, true); send(summary(state)); return; }
    mkdirSync(dir, { recursive: true });
    // Windows releases the named pipe even on a hard crash. The PID file is for the monitor.
    const mutex = controlServer(state);
    mutex.listen(pipeName());
    try { await once(mutex, 'listening'); }
    catch (e) { if (e.code === 'EADDRINUSE') throw new Error('Automatik läuft bereits.'); throw e; }
    const pause = () => requestStop(stop);
    try {
        if (alive(join(queue, 'queue.lock'))) throw new Error('Warteschlange bereits aktiv.');
        const priority = new Map();
        if (retryFirst) {
            const previous = read(status);
            if (previous.root !== state.root || previous.running) throw new Error('Wiederholung erfordert einen beendeten Lauf desselben Ordners.');
            for (const item of previous.items) {
                if (item.phase === 'Prüfung nötig') priority.set(item.path, previous.items.length + priority.size + 1);
                else if (item.retryLast) priority.set(item.path, priority.size + 1);
            }
        }
        rmSync(stop, { force: true });
        save(lock, process.pid);
        process.on('SIGINT', pause);
        process.on('SIGTERM', pause);
        try {
            persist(state);
            await scan(state, false);
            const pending = state.items.filter(i => i.phase === 'Wartet')
                .sort((a,b) => (priority.get(b.path) ?? 0) - (priority.get(a.path) ?? 0) ||
                    Number(!!a.retryLast) - Number(!!b.retryLast));
            if (pending.length && !existsSync(stop)) {
                state.phase = 'Vorbereitung';
                persist(state);
                checkDisk();
                const check = await worker(['doctor.mjs', '--tools-only']);
                if (check.code !== 0) throw new Error(check.error);
                state.phase = 'Analyse';
                persist(state);
                let consecutive = 0;
                for (let n = 0; n < pending.length && !existsSync(stop); n += 8) {
                    const group = pending.slice(n, n + 8);
                    await batch(state, group);
                    for (const item of group) {
                        consecutive = item.phase === 'Prüfung nötig' ? consecutive + 1 : 0;
                        if (consecutive >= 8 && !existsSync(stop)) {
                            throw new Error('Acht Filme in Folge fehlgeschlagen. Werkzeuge und Laufwerk prüfen.');
                        }
                    }
                }
            }
            state.stopped = existsSync(stop);
            if (!state.stopped && (state.failed || state.issueCount)) {
                throw new Error(state.failed + ' Filmfehler, ' + state.issueCount + ' Scanfehler. Details im Status.');
            }
        } catch (e) {
            state.error = e.message;
            throw e;
        } finally {
            state.running = false;
            state.phase = state.error ? 'Fehler' : state.stopped ? 'Angehalten' : 'Abgeschlossen';
            state.endedUtc = new Date().toISOString();
            try { persist(state); }
            finally { rmSync(lock, { force: true }); }
        }
        const { items, ...result } = state;
        send(result);
    } finally { mutex.close(); }
}

try {
    const [mode, input, flag, ...rest] = process.argv.slice(2);
    if (mode === 'run' && input && !rest.length && [undefined, '--dry-run', '--retry-failed-first'].includes(flag)) {
        await run(input, flag === '--dry-run', flag === '--retry-failed-first');
    } else if (mode === 'stop' && !flag && !rest.length) {
        const state = existsSync(status) ? read(status) : null;
        if (input && input !== state?.runId) throw new Error('Der ausgewählte Lauf ist nicht mehr aktiv.');
        if (state?.running && state.runId) {
            const reply = await contactOwner('stop ' + state.runId);
            if (reply !== state.runId) throw new Error('Der Lauf konnte nicht angehalten werden.');
        }
    } else if (mode === 'status' && !input) {
        const state = existsSync(status) ? read(status) : summary({ phase: 'Bereit', running: false, items: [] });
        if (state.running && (state.runId ? await contactOwner('status') !== state.runId : !alive(lock))) {
            Object.assign(state, { running: false, stopped: true, phase: 'Unterbrochen' });
        }
        summary(state);
        send(state);
    } else throw new Error('Aufruf: node auto.mjs run <Ordner> [--dry-run|--retry-failed-first] | stop [runId] | status');
} catch (e) {
    console.error(e.message);
    process.exitCode = 1;
}
