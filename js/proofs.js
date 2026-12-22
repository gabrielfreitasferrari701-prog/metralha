/* Comprovante no estado: texto antigo em Base64 (data:...) ou ponteiro para o arquivo no Storage. */
export const isStoredProof = v => !!v && typeof v === 'object' && typeof v.storagePath === 'string';
/* Chave de comparação: o nome do arquivo no Storage é o SHA-256 do conteúdo. */
export const proofKey = v => !v ? '' : isStoredProof(v) ? 'sha:' + v.storagePath.split('/').pop().split('.')[0] : String(v);
export const sameProof = (a, b) => !!a && !!b && proofKey(a) === proofKey(b);
export const proofIsPdf = v => isStoredProof(v) ? v.mimeType === 'application/pdf' : /^data:application\/pdf|\.pdf(\?|$)/i.test(String(v || ''));
