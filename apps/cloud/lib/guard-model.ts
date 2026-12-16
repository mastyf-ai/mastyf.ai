/**
 * The one place that names the Mastyf Guard 1.5B checkpoint the site links to and
 * that licence tokens pin. Change the repo and revision here, together, and only after
 * the candidate wins the same held-out evaluation as the current one.
 *
 * Guard 1.5B is an open research model: free to download behind Hugging Face's access
 * form, cited by the paper. No paid plan sells it or depends on it at runtime; paid
 * plans run Protocol X and Foresight-L.
 */
export const GUARD_MODEL_REPO = 'Rudraneel93/mastyf-guard-1.5b-v2-boundary-sharpened';
export const GUARD_MODEL_REVISION = 'd59a6aa01f9139dff106146addb04109afa69c03';
export const GUARD_MODEL_URL = `https://huggingface.co/${GUARD_MODEL_REPO}`;
/** Gateway release that licence tokens name. */
export const GATEWAY_VERSION = '0.1.1';
