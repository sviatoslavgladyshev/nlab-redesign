import { build } from './cryostat-mesh.js';
const m = build();
postMessage(m, [m.v.buffer, m.i.buffer]);
close();
