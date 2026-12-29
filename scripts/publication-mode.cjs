// Only literal data edits can use Quick Publish. Compare against the live
// revision so a cancelled, failed or queued code push still gets full checks.
const {execFileSync} = require('node:child_process');
const git = (...args) => execFileSync('git',args,{encoding:'utf8',maxBuffer:8000000});
const configs = /^js\/(commerce-config|homepage-config|trip-content-config)\.json$/;
const scripts = /^js\/(featured-trips|trips-data|trip-content-defaults)\.js$/;
const photo = /^images\/(gallery|device-covers|trips)\/[\w ./()-]+\.(png|jpe?g|webp|avif)$/i;

function literal(n) {
  if (!n) return false;
  if (n.type === 'Literal') return !n.regex && !n.bigint;
  if (n.type === 'UnaryExpression') return n.operator === '-' && n.argument.type === 'Literal';
  if (n.type === 'ArrayExpression') return n.elements.every(literal);
  return n.type === 'ObjectExpression' && n.properties.every(p =>
    p.type === 'Property' && !p.computed && p.kind === 'init' && !p.method && literal(p.value));
}
function structure(source) {
  const ast = require('acorn').parse(source,{ecmaVersion:2024});
  return ast.body.map(n=>{
    if (n.type==='VariableDeclaration' && n.declarations.every(d=>d.id.type==='Identifier' && literal(d.init)))
      return [n.kind,...n.declarations.map(d=>d.id.name)];
    const e=n.expression;
    if (e?.type==='AssignmentExpression' && e.operator==='=' && literal(e.right) &&
        source.slice(e.left.start,e.left.end)==='window.TRIP_CONTENT_CONFIG') return 'config';
    return source.slice(n.start,n.end);
  });
}
function classify(changes, read, message) {
  let uploadsOnly = changes.length > 0;
  for (const [status,name] of changes) {
    if (photo.test(name) && status==='A') continue;
    uploadsOnly=false;
    if (status!=='M') return 'full';
    if (configs.test(name)) { JSON.parse(read(name,true)); continue; }
    if (!scripts.test(name)) return 'full';
    if (JSON.stringify(structure(read(name,false)))!==JSON.stringify(structure(read(name,true)))) return 'full';
  }
  if (uploadsOnly && /^(Upload device cover for |Update display image for |Add gallery image for )/.test(message)) return 'stage';
  return changes.length ? 'quick' : 'full';
}
async function route() {
  if (process.env.GITHUB_EVENT_NAME!=='push' || process.env.GITHUB_REF!=='refs/heads/main') return 'full';
  const response=await fetch('https://www.teamweekendtrekkers.com/site-revision.txt?run='+process.env.GITHUB_RUN_ID,
    {redirect:'error',signal:AbortSignal.timeout(5000)});
  const live=(await response.text()).trim();
  if (!response.ok || !/^[a-f0-9]{40}$/.test(live)) return 'full';
  // The common single-push case already has both revisions.
  if (git('rev-list','--max-count=2','HEAD').trim().split('\n').indexOf(live) === -1) {
    git('fetch','--filter=blob:none','--no-tags','--depth=1','origin',live);
  }
  const parts=git('diff','--no-renames','--name-status','-z',live,'HEAD').split('\0');
  const changes=[];
  for (let i=0;i<parts.length-1;i+=2) changes.push([parts[i],parts[i+1]]);
  console.log('Changes since',live,changes.length);
  // JSON settings and photo-only publishes need no JavaScript parser.
  if(changes.some(([,name])=>scripts.test(name)) &&
     changes.every(([,name])=>scripts.test(name)||configs.test(name)||photo.test(name))){
    execFileSync('npm',['install','--no-save','--ignore-scripts','--no-audit','--no-fund','acorn@8.15.0'],{timeout:20000});
  }
  return classify(changes,(name,current)=>git('show',(current?'HEAD':live)+':'+name),git('log','-1','--format=%s'));
}
module.exports={classify};
if (require.main===module) route().catch(e=>{console.warn('Using full checks:',e.message);return 'full';}).then(mode=>{
  console.log('Publication mode:',mode);
  require('node:fs').appendFileSync(process.env.GITHUB_OUTPUT,'mode='+mode+'\n');
});
