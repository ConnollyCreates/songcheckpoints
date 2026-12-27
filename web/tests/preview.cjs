const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../site');
const types={'.css':'text/css','.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.mp3':'audio/mpeg','.m4a':'audio/mp4','.webmanifest':'application/manifest+json','.png':'image/png','.json':'application/json','.svg':'image/svg+xml'};
http.createServer((req,res)=>{
  let name=(req.url||'').split('?')[0].slice(1)||'index.html';
  const friends=name.startsWith('friends/');
  if(friends)name=name.slice(8)||'index.html';
  if(!/^[A-Za-z0-9._-]+$/.test(name)){res.writeHead(404);res.end();return}
  const file=name==='SignalRun.m4a'?path.resolve(__dirname,'../../App/Resources/SignalRun.m4a'):path.join(friends?path.resolve(__dirname,'../friends'):root,name);
  if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
  const data=fs.readFileSync(file);
  if(process.env.SC_WHOLE_FILE==='1' && name==='SignalRun.m4a') {
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':data.length});
    res.end(data);
    return;
  }
  const range=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');
  const headers={'Content-Type':types[path.extname(name)]||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'no-cache'};
  if(range){
    let start=+range[1],end=range[2]?Math.min(+range[2],data.length-1):data.length-1;
    if(start>end){res.writeHead(416);res.end();return}
    headers['Content-Range']='bytes '+start+'-'+end+'/'+data.length;
    headers['Content-Length']=end-start+1;res.writeHead(206,headers);res.end(data.subarray(start,end+1));
  }else{headers['Content-Length']=data.length;res.writeHead(200,headers);res.end(data)}
}).listen(Number(process.env.SC_PORT||48226),'127.0.0.1',()=>console.log('Local: http://127.0.0.1:'+(process.env.SC_PORT||48226)));
