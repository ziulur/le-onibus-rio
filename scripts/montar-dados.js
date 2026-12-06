// Lê os arquivos GTFS (pasta) e gera dados.json para o app
const fs=require('fs'),path=require('path');
const {buildData}=require('../core.js');
const dir=process.argv[2]||'gtfs',out=process.argv[3]||'dados.json';
const find=n=>{const w=[dir];while(w.length){const d=w.pop();for(const f of fs.readdirSync(d)){const p=path.join(d,f);if(fs.statSync(p).isDirectory())w.push(p);else if(f===n)return p}}return null};
const files={};
for(const n of ['stops.txt','routes.txt','trips.txt','stop_times.txt','frequencies.txt']){const p=find(n);if(p)files[n]=fs.readFileSync(p,'utf8')}
if(!files['stops.txt']||!files['stop_times.txt']){console.error('GTFS incompleto');process.exit(1)}
const d=buildData(files);
if(d.pats.length<50){console.error('Poucas linhas ('+d.pats.length+'), algo deu errado');process.exit(1)}
fs.writeFileSync(out,JSON.stringify(d));
console.log(`OK: ${d.stops.length} pontos, ${d.routes.length} linhas, ${d.pats.length} trajetos, ${(fs.statSync(out).size/1048576).toFixed(1)} MB`);
