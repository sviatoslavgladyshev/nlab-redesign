// Go to another page of the app (any address the router knows). Used wherever a click on a link is not enough.
export const go = (url, { replace = false } = {}) => dispatchEvent(new CustomEvent('navigate', { detail: { url: new URL(url, document.baseURI), replace } }));
