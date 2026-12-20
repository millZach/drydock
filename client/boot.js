// Runs first. Phones and tablets get one sentence and download nothing else: the game needs a mouse or a controller.
const has = (q) => matchMedia(q).matches;
const handheld = /iPhone|iPod|iPad|Android/.test(navigator.userAgent) || (has('(any-pointer: coarse)') && !has('(any-pointer: fine)'));       // an iPad says it is a Mac
if (handheld) for (const id of ['p-loading', 'keys', 'p-phone']) document.getElementById(id).hidden = id !== 'p-phone';
else import('./main.js');
