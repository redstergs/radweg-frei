import {mkdir,copyFile,cp} from "node:fs/promises";
await mkdir("public/vendor",{recursive:true});
for(const name of ["leaflet.js","leaflet.css"])await copyFile("node_modules/leaflet/dist/"+name,"public/vendor/"+name);
await copyFile("node_modules/leaflet/LICENSE","public/vendor/leaflet-LICENSE.txt");
await cp("node_modules/leaflet/dist/images","public/vendor/images",{recursive:true});

await copyFile("node_modules/exifr/dist/full.umd.js","public/vendor/exifr.js");
await copyFile("node_modules/exifr/LICENSE","public/vendor/exifr-LICENSE.txt");
