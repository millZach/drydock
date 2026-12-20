// Runs first. Whoever can't play is told why, and downloads nothing else.
const $ = (id) => document.getElementById(id), has = (q) => matchMedia(q).matches;
const handheld = /iPhone|iPod|iPad|Android/.test(navigator.userAgent) || (has('(any-pointer: coarse)') && !has('(any-pointer: fine)'));       // an iPad says it is a Mac

/** What draws 3D here: the graphics card's name, or null when the browser can't or won't. */
function card() {
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return null;
  const named = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return name;
}
const by = handheld ? null : card();
const why = handheld ? 'A 1v1 sniper game. Open this page on a computer, with a mouse or a controller.'
  : by === null ? 'This browser is not able to show 3D graphics, and the game needs them. Turn on graphics acceleration in the browser\u2019s settings and restart it, or open this page in Chrome or Edge.' : '';

if (why) { $('sorry').textContent = why; for (const id of ['p-loading', 'keys', 'p-sorry']) $(id).hidden = id !== 'p-sorry'; }
else {
  // drawn by the processor: it runs, at a few frames a second
  if (/SwiftShader|llvmpipe|softpipe|Basic Render|Software/i.test(by)) $('loading-text').textContent = $('notice').textContent = 'This browser is not using your graphics card, so the game will be very slow. Turn on graphics acceleration in the browser\u2019s settings and restart it.';
  import('./main.js').catch((e) => { console.error(e); $('loading-text').textContent = `The game did not start (${e.message}). Reload the page, or open it in Chrome or Edge.`; });
}
