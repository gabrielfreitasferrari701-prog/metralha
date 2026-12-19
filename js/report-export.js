// Standalone, offline data PDF. Standard PDF fonts (WinAnsi), searchable text,
// page headers/footers, repeated table headings, vector QR from our own generator.
const cp1252={'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159};
const clean=v=>String(v??'').replace(/\u00a0/g,' ').replace(/\r/g,'').normalize('NFC').replace(/✓/g,'OK').replace(/✕/g,'X');
const hex=v=>Array.from(clean(v),ch=>{const n=ch.codePointAt(0);return (cp1252[ch]??(n>=32&&n<=255?n:63)).toString(16).padStart(2,'0');}).join('');
const wrap=(v,max)=>{
 const lines=[];for(const part of clean(v).split('\n')){let line='';for(let word of part.trim().split(/\s+/)){while(word.length>max){if(line){lines.push(line);line='';}lines.push(word.slice(0,max));word=word.slice(max);}if(line&&line.length+word.length+1>max){lines.push(line);line='';}line+=(line&&word?' ':'')+word;}lines.push(line);}
 return lines.length?lines:[''];
};
export function makePdf(title,blocks,{created=''}={}){
 const landscape=blocks.some(b=>b.type==='table'&&Math.max(b.header?.length||0,...b.rows.map(r=>r.length))>5);
 const width=landscape?842:595,height=landscape?595:842,margin=34,content=width-margin*2;
 let pages=[],ops=[],y=0;
 const dec=v=>Number(v.toFixed(3));
 const text=(s,x,top,size=10,bold=false)=>ops.push(`0.08 0.11 0.17 rg BT /${bold?'F2':'F1'} ${size} Tf 1 0 0 1 ${dec(x)} ${dec(height-top-size)} Tm <${hex(s)}> Tj ET`);
 const rect=(x,top,w,h,color)=>ops.push(`${color} rg ${dec(x)} ${dec(height-top-h)} ${dec(w)} ${dec(h)} re f`);
 const line=(x,top,w)=>rect(x,top,w,.5,'0.82 0.85 0.89');
 function start(){if(ops.length)pages.push(ops.join('\n'));ops=[];rect(margin,25,5,26,'0.76 0.09 0.14');text('ATLÉTICA METRALHA',margin+12,24,11,true);text(created?('Gerado em '+created):'A.A.A.P.H.K.',margin+12,38,8);line(margin,height-37,content);text('Metralha | Página '+(pages.length+1),margin,height-29,9);y=61;}
 function ensure(h){if(y+h>height-48)start();}
 function paragraph(v,size=10,bold=false){const chars=Math.floor(content/(size*.6));for(const l of wrap(v,chars)){ensure(size+5);text(l,margin,y,size,bold);y+=size+4;}y+=5;}
 start();paragraph(title,16,true);
 function table(b){
  const n=Math.max(b.header?.length||0,...b.rows.map(r=>r.length));if(!n)return;
  // Very wide form exports become labelled records instead of tiny unreadable columns.
  if(n>9){for(const [i,r] of b.rows.entries()){ensure(30);paragraph('Registro '+(i+1),11,true);r.forEach((v,j)=>paragraph((b.header?.[j]||'Campo '+(j+1))+': '+clean(v),10));y+=5;}return;}
  const cw=content/n,size=9,chars=Math.max(5,Math.floor((cw-10)/(size*.6))),lh=12;
  const cellRows=row=>Array.from({length:n},(_,i)=>wrap(row[i]??'',chars));
  const hdr=b.header?.length?cellRows(b.header):null;
  const chunks=(ls,startAt,endAt,header)=>{const h=(endAt-startAt)*lh+9;if(header)rect(margin,y,content,h,'0.91 0.93 0.96');ls.forEach((cl,i)=>cl.slice(startAt,endAt).forEach((l,j)=>text(l,margin+i*cw+5,y+3+j*lh,size,header)));y+=h;line(margin,y,content);};
  const drawHeader=()=>{if(hdr){const h=Math.max(...hdr.map(x=>x.length));if(h*lh+9>height-115)throw Error('Cabeçalho muito extenso.');ensure(h*lh+9);chunks(hdr,0,h,true);}};
  ensure(50);drawHeader();
  for(const row of b.rows){const ls=cellRows(row),count=Math.max(...ls.map(x=>x.length));let offset=0;while(offset<count){let room=Math.floor((height-48-y-9)/lh);if(room<=0||offset===0&&count>room&&count*lh+9<height-170){start();drawHeader();room=Math.floor((height-48-y-9)/lh);}if(room<=0)throw Error('Tabela muito alta.');const end=Math.min(count,offset+room);chunks(ls,offset,end,false);offset=end;if(offset<count){start();drawHeader();}}}
  y+=9;
 }
 for(const b of blocks){if(b.type==='table'){table(b);continue;}if(b.type==='qr'){const size=132,n=b.size;ensure(size+12);rect(margin,y,size,size,'1 1 1');const unit=size/n;for(const [x,dy,w] of b.runs)rect(margin+x*unit,y+dy*unit,w*unit,unit,'0 0 0');y+=size+10;continue;}if(b.text)paragraph(b.text,b.type==='heading'?12:10,b.type==='heading');}
 if(ops.length)pages.push(ops.join('\n'));
 const objs=[null,'<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>'];
 const kids=[];for(const commands of pages){const id=objs.length;kids.push(id+' 0 R');objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id+1} 0 R >>`);objs.push(`<< /Length ${commands.length} >>\nstream\n${commands}\nendstream`);}
 objs[2]=`<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(' ')}] >>`;
 let pdf='%PDF-1.4\n',offsets=[0];for(let i=1;i<objs.length;i++){offsets[i]=pdf.length;pdf+=i+' 0 obj\n'+objs[i]+'\nendobj\n';}
 const xref=pdf.length;pdf+='xref\n0 '+objs.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objs.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return pdf;
}
export function reportBlocks(html){
 const parsed=new DOMParser().parseFromString(String(html),'text/html'),out=[];
 const txt=e=>{if(e.nodeType===3)return e.textContent;if(e.nodeType!==1)return '';if(e.tagName==='BR')return '\n';return Array.from(e.childNodes,txt).join('')+( /^(DIV|P|LI)$/.test(e.tagName)?'\n':'');};
 const walk=e=>{
  if(e.nodeType===3){const t=e.textContent.trim();if(t)out.push({type:'text',text:t});return;}
  if(e.nodeType!==1||['SCRIPT','STYLE','IMG'].includes(e.tagName))return;
  if(e.localName==='svg'){
   const view=e.getAttribute('viewBox')?.split(/\s+/).map(Number),d=e.querySelector('path')?.getAttribute('d')||'';
   const runs=[...d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)].map(m=>m.slice(1).map(Number));
   if(view?.[2]>0&&runs.length)out.push({type:'qr',size:view[2],runs});else if(e.getAttribute('aria-label'))out.push({type:'text',text:e.getAttribute('aria-label')});return;
  }
  if(e.tagName==='TABLE'){const rows=Array.from(e.rows),header=rows[0]&&Array.from(rows[0].cells).every(c=>c.tagName==='TH')?Array.from(rows.shift().cells,c=>txt(c).trim()):null;out.push({type:'table',header,rows:rows.map(r=>Array.from(r.cells,c=>txt(c).trim()))});return;}
  if(/^H[1-6]$/.test(e.tagName)){out.push({type:'heading',text:txt(e).trim()});return;}
  if(e.querySelector('table,svg,h1,h2,h3,h4,h5,h6')||['BODY','UL','OL'].includes(e.tagName)){for(const ch of e.childNodes)walk(ch);return;}
  const t=txt(e).trim();if(t)out.push({type:'text',text:(e.tagName==='LI'?'• ':'')+t});
 };walk(parsed.body);return out;
}
