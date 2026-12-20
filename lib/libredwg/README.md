# LibreDWG for the web (unmodified third-party component)

Files: `dist/libredwg-web.js`, `wasm/libredwg-web.js`, `wasm/libredwg-web.wasm`, copied unchanged from the npm package
`@mlightcad/libredwg-web` version 0.9.16 (https://github.com/mlightcad/libredwg-web), which is built from GNU LibreDWG
(https://www.gnu.org/software/libredwg/).

Licence: GNU General Public License, version 3 (GPL-3.0). Full text: https://www.gnu.org/licenses/gpl-3.0.txt
Source code: the two links above.

Resero Site loads this component on its own, only when someone opens a DWG or DXF file in the Markup section (see `js/mkdwg.js`).
It is not built into the rest of the app. To take CAD reading out, delete this folder and `js/mkdwg.js` will report that the
reader is missing; everything else carries on.
