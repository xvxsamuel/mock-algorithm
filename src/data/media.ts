/**
 * Where the real clip library is hosted for the website: a Cloudflare
 * Worker serving `library.json`, `clips/` and `posters/`, re-encoded small
 * for the web (480x854). The clips are kept out of git on purpose; delete
 * the Worker and the site falls back to the drawn cards. A laptop with its
 * own `public/media/` folder plays that instead (useMediaLibrary).
 */
export const REMOTE_MEDIA = "https://mock-algorithm-media.keve.workers.dev/";
