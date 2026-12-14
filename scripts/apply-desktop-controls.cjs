const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.argv[2]||'web';
const version=process.env.ACCESS_BUILD||"desktop-controls-v1";
assert.match(version,/^[a-zA-Z0-9-]+$/);
const css=fs.readFileSync(path.join(__dirname,'desktop-controls.css'));
fs.writeFileSync(path.join(root,'assets/desktop-controls.css'),css);
const add=(s,a,b)=>{assert(s.includes(a),a);return s.replace(a,b)};
const pages={'':'home','claim':'claim','board':'board','size':'size','flow':'flow','flow/check':'pool','explore':'explore'};
for(const [route,kind] of Object.entries(pages)){
 const filename=path.join(root,route,'index.html');
 let s=fs.readFileSync(filename,'utf8');
 assert(!s.includes('/assets/desktop-controls.css?v='));
 s=add(s,'</head>','<link rel="stylesheet" href="/assets/desktop-controls.css?v='+version+'">\n</head>');
 if(['board','size','flow','pool','explore'].includes(kind))s=add(s,'<body>','<body class="access-layout-'+kind+'">');
 if(kind==='home'){
   s=add(s,'<div class="frame analysis-inner">\n        <div>','<div class="frame analysis-inner">\n        <div class="signal-analysis-copy"><div class="analysis-intro">');
   s=add(s,'          <div class="analysis-actions">','        </div><div class="analysis-actions">');
   s=add(s,'          </div>\n        </div>\n        <figure class="bands">','          </div></div>\n        <figure class="bands">');
   s=add(s,'          <a class="inline-action" href="/claim/?','          <div class="receipt-actions"><a class="inline-action" href="/claim/?');
   s=add(s,'        </aside>','        </div></aside>');
 }
 if(kind==='flow'){
  s=add(s,'<label>Token <select id="ticker">','<div class="flow-filter-row"><label>Token <select id="ticker">');
  s=add(s,'<p id="count" role="status">','</div><p id="count" role="status">');
 }
 fs.writeFileSync(filename,s);
}
