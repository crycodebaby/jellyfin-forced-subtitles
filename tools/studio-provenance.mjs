// Trusted host boundary. No transport, model discovery, secrets on disk or
// text in receipts. The host witnesses a completed local exchange. A model
// name, an address or a cached review alone cannot establish that fact.
import { createPublicKey, sign, verify } from 'node:crypto';
import { assembleReview, validateRows } from '../subtitle-queue.mjs';
import { check, digest, indexById, positive, sha256, validHash } from './scene-evidence.mjs';

const verifiers = new WeakSet();
const schema = 'studio-translation-v1';
const clean = value => typeof value === 'string' && value.trim().length > 0;
const fingerprint = hash => validHash(hash) && !/^0+$/.test(hash);
const bytes = value => Buffer.from(JSON.stringify(value));
const signature = (input, key) => {
    check(key?.type === 'private' && key.asymmetricKeyType === 'ed25519');
    return sign(null, bytes(input), key).toString('hex');
};
function authentic(input, stamp, key) {
    check(key?.type === 'public' && key.asymmetricKeyType === 'ed25519' &&
        typeof stamp === 'string' && /^[a-f0-9]{128}$/.test(stamp) &&
        verify(null, bytes(input), key, Buffer.from(stamp, 'hex')));
}
function parse(raw) {
    // JSON syntax errors can include the original request in their message.
    try {
        check((typeof raw === 'string' || raw instanceof Uint8Array) && raw.length > 0);
        return JSON.parse(typeof raw === 'string' ? raw : new TextDecoder('utf-8', { fatal:true }).decode(raw));
    } catch { throw new Error('Lokaler Übersetzungsbeleg unlesbar.'); }
}
export function simulatedModel(model) {
    const name = typeof model === 'string' ? model.replace(/:latest$/i,'') : '';
    return !clean(name) || /test|simulat|mock|fake|demo|cloud|fixture/i.test(name);
}
function origin(fields) {
    const { runId, assetRevision, audioIndex, model, backend, modelHash } = fields;
    check(typeof runId === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(runId) &&
        fingerprint(assetRevision) && Number.isSafeInteger(audioIndex) && audioIndex >= 0 &&
        !simulatedModel(model) &&
        ['ollama','llama.cpp'].includes(backend) && fingerprint(modelHash));
    return { runId, assetRevision, audioIndex, model, backend, modelHash };
}
export function localMetadata(fields) {
    const stack = [fields];
    const seen = new Set();
    while (stack.length) {
        const item = stack.pop();
        if (!item || typeof item !== 'object' || ArrayBuffer.isView(item) || seen.has(item)) continue;
        seen.add(item);
        if (item.error || item.remote_model || item.remote_host || item.remote ||
            item.mock || item.fake || item.cloud ||
            (item.simulated !== undefined && item.simulated !== false) ||
            (item.local !== undefined && item.local !== true)) return false;
        for (const value of Object.values(item)) if (value && typeof value === 'object') stack.push(value);
    }
    return true;
}
const inputHash = r => digest([r.id, r.original, r.language]);
const outputHash = (r, status) => digest([r.id, r.sourceLanguage, status, r.de]);

function checkEndpoint(endpoint,backend) {
    // Match the literal transport target. URL parsing would normalize
    // shorthand, numeric host aliases, credentials or paths before checking.
    check(typeof endpoint === 'string');
    const match = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})(\/api\/chat|\/v1\/chat\/completions)$/.exec(endpoint);
    check(match && Number(match[1]) <= 65535 &&
        match[2] === (backend === 'ollama' ? '/api/chat' : '/v1/chat/completions'));
}

// Call once per successful translation batch (including successful split
// retries), before any audit or editorial changes. Never pass an audit call.
export function captureTranslation(call, privateKey) {
    const { endpoint, request, response, model, backend } = call;
    const source = origin(call);
    check(localMetadata(call));
    check(call.local === true && call.simulated === false && call.httpStatus === 200);
    const ollama = backend === 'ollama';
    checkEndpoint(endpoint,backend);
    const req = parse(request), res = parse(response);
    check(localMetadata(req) && localMetadata(res));
    check(req.model === model && res.model === model && req.stream === false &&
        Array.isArray(req.messages) && req.messages.length === 2 &&
        req.messages[0]?.role === 'system' && clean(req.messages[0].content) &&
        req.messages[1]?.role === 'user' && clean(req.messages[1].content));
    const cues = parse(req.messages[1].content);
    check(localMetadata(cues));
    check(indexById(cues).size > 0 && cues.length <= 20);
    const format = ollama ? req.format : req.response_format?.json_schema?.schema;
    const items = format?.properties?.rows;
    const required = items?.items?.required;
    check(items?.minItems === cues.length && items.maxItems === cues.length &&
        Array.isArray(required) && ['id','sourceLanguage','status','de'].every(k => required.includes(k)));
    if (ollama) check(res.done === true && res.done_reason === 'stop');
    else check(Array.isArray(res.choices) && res.choices.length === 1 && res.choices[0]?.finish_reason === 'stop');
    const message = ollama ? res.message : res.choices[0].message;
    check(message?.role === 'assistant' && clean(message.content));
    const answer = parse(message.content);
    check(localMetadata(answer));
    const results = validateRows(cues, answer.rows);
    const links = cues.map((cue,i) => {
        const row = results[i];
        check(Object.keys(cue).length === 3 && clean(cue.original) && clean(cue.language) &&
            answer.rows[i].id === cue.id && clean(row.sourceLanguage));
        return { id:cue.id, input:inputHash(cue), status:row.status,
            output:outputHash({...row, de:row.de.replace(/\s+/gu,' ')},row.status) };
    });
    const data = { schema, kind:'exchange', ...source, endpoint,
        requestHash:sha256(request), responseHash:sha256(response), links };
    return { data, signature:signature(data,privateKey) };
}

function inspect(binding, captures, runId, modelHash, publicKey, endpoint) {
    const source = origin({...binding,runId,modelHash});
    checkEndpoint(endpoint,binding.backend);
    check(positive(binding.version) && binding.id === digest([binding.assetRevision,binding.manifest]) &&
        [binding.manifest,binding.activityHash,binding.draftHash,binding.reviewHash].every(fingerprint) &&
        Array.isArray(captures) && captures.length > 0);
    const links = [];
    for (const {data,signature:stamp} of captures) {
        authentic(data,stamp,publicKey);
        check(data.schema === schema && data.kind === 'exchange' && data.endpoint === endpoint &&
            digest(origin(data)) === digest(source) &&
            fingerprint(data.requestHash) && fingerprint(data.responseHash) &&
            Array.isArray(data.links) && data.links.length > 0);
        links.push(...data.links);
    }
    indexById(links);
    return links;
}

// The manifest and editorial revision exist only after the inference. The
// host must associate the captures with this exact run before countersigning.
export function sealTranslationRun({binding, captures, runId, modelHash}, privateKey) {
    const copy = structuredClone({binding,captures});
    inspect(copy.binding,copy.captures,runId,modelHash,createPublicKey(privateKey),copy.captures?.[0]?.data?.endpoint);
    const data = { schema, kind:'edition', runId, modelHash, binding:copy.binding, capturesHash:digest(copy.captures) };
    return { data, signature:signature(data,privateKey), captures:copy.captures };
}

export function createModelVerifier({publicKey, runId, modelHash, endpoint, evidence}) {
    const {data,signature:stamp,captures} = structuredClone(evidence);
    authentic(data,stamp,publicKey);
    check(data.schema === schema && data.kind === 'edition' && data.runId === runId &&
        data.modelHash === modelHash && data.capturesHash === digest(captures));
    const links = inspect(data.binding,captures,runId,modelHash,publicKey,endpoint);
    const verifier = (input, rows) => {
        check(digest(input) === digest(data.binding));
        // Music and explicitly skipped non-dialogue have no translation
        // request. Never exclude translated text or a known language result.
        const expected = rows.filter(row => {
            if (row.de || row.sourceLanguage || !['music','unclear'].includes(row.status)) return true;
            // Worker exclusions return before adopting the model language.
            // A music label assigned to ordinary speech must not hide a gap.
            const probe = assembleReview(row,{status:'unclear',de:'',sourceLanguage:'und'});
            return probe.sourceLanguage === 'und' || probe.status !== row.status;
        });
        check(links.length === expected.length);
        for (const [i, row] of expected.entries()) {
            const link = links[i];
            check(row.id === link.id && inputHash(row) === link.input &&
                outputHash(row,link.status) === link.output &&
                (row.status === link.status || row.status === 'unclear' ||
                    (row.status === 'overlap' && link.status === 'foreign')));
        }
        return { schema, bindingHash:digest(input), sealHash:digest([data,stamp]), modelHash,
            runHash:sha256(runId), endpointHash:sha256(endpoint),
            signerHash:sha256(publicKey.export({format:'der',type:'spki'})),
            requestHash:digest(captures.map(c => c.data.requestHash)),
            responseHash:digest(captures.map(c => c.data.responseHash)), batches:captures.length, covered:links.length };
    };
    verifiers.add(verifier);
    return verifier;
}

// Keep untrusted CLI data and arbitrary callbacks out of the verified path.
export const isModelVerifier = fn => verifiers.has(fn);

// Keep the signed evidence with the host. A restart can check the local
// summary and its job scope, but cannot substitute for the host's public key.
export function receiptScope(job, proof) {
    return digest([job.id,job.asset,job.manifest,job.stream,job.activityHash,job.draftHash,proof]);
}
export function checkModelReceipt(job) {
    const {scopeHash,...proof} = job.modelEvidence;
    check(proof.schema === schema && positive(proof.version) && proof.version < job.version &&
        (!['review','checked'].includes(job.phase) || proof.version === job.version - 1) &&
        [proof.bindingHash,proof.sealHash,proof.modelHash,proof.runHash,proof.endpointHash,
            proof.signerHash,proof.requestHash,proof.responseHash].every(fingerprint) &&
        positive(proof.batches) && positive(proof.covered) && proof.batches <= proof.covered &&
        proof.covered <= job.rows.length && Number.isSafeInteger(proof.editedTranslations) &&
        proof.editedTranslations >= 0 && proof.editedTranslations <= job.rows.length &&
        proof.reviewHash === digest(job.rows) && scopeHash === receiptScope(job,proof));
}
