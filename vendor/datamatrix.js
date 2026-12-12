/* Standalone GS1 DataMatrix ECC200 encoder.
 * Data Matrix placement algorithm adapted from the public ReportLab ECC200 reference
 * (Kyle Macfarlane, huBarcode placement approach). Selects the smallest supported
 * square symbol, with ASCII encodation and GS1 FNC1. No network dependencies.
 */
(function(global){'use strict';
const ECC_FACTORS=[175,9,223,238,12,17,220,208,100,29,175,170,230,192,215,235,150,159,36,223,38,200,132,54,228,146,218,234,117,203,29,232,144,238,22,150,201,117,62,207,164,13,137,245,127,67,247,28,155,43,203,107,233,53,143,46];
const SYMBOLS=[{"size":10,"regions":1,"capacity":3,"ecc":5},{"size":12,"regions":1,"capacity":5,"ecc":7},{"size":14,"regions":1,"capacity":8,"ecc":10},{"size":16,"regions":1,"capacity":12,"ecc":12},{"size":18,"regions":1,"capacity":18,"ecc":14},{"size":20,"regions":1,"capacity":22,"ecc":18},{"size":22,"regions":1,"capacity":30,"ecc":20},{"size":24,"regions":1,"capacity":36,"ecc":24},{"size":26,"regions":1,"capacity":44,"ecc":28},{"size":32,"regions":1,"capacity":62,"ecc":36},{"size":32,"regions":2,"capacity":49,"ecc":28},{"size":36,"regions":2,"capacity":74,"ecc":36},{"size":40,"regions":2,"capacity":98,"ecc":42},{"size":44,"regions":2,"capacity":144,"ecc":56}];
const gfExp=new Array(512),gfLog=new Array(256).fill(0);
let x=1;for(let i=0;i<255;i++){gfExp[i]=x;gfLog[x]=i;x<<=1;if(x&256)x^=301;}for(let i=255;i<512;i++)gfExp[i]=gfExp[i-255];
function mul(a,b){return a&&b?gfExp[(gfLog[a]+gfLog[b])%255]:0;}
function asciiCodewords(str,capacity){const out=[232]; // first FNC1: GS1 identification
  for(let i=0;i<str.length;i++){
    const c=str.charCodeAt(i);
    if(c===29){out.push(232);continue;} // variable field separator FNC1
    if(c>=48&&c<=57 && i+1<str.length){let n=str.charCodeAt(i+1);if(n>=48&&n<=57){out.push(130+10*(c-48)+(n-48));i++;continue;}}
    if(c>127){throw Error('Код содержит неподдерживаемый символ Unicode в позиции '+(i+1));}
    out.push(c+1);
  }
  if(capacity!==null){
    if(out.length>capacity)throw Error('Код превышает вместимость символа DataMatrix.');
    if(out.length<capacity){out.push(129);while(out.length<capacity){const pos=out.length+1;const r=((149*pos)%253)+1;const val=129+r;out.push(val<=254?val:val-254);}}
  }
  return out;
}
function ecc(data,count){const factors=count===56?ECC_FACTORS:generator(count);let parity=new Array(count).fill(0);
  for(const d of data){let v=d^parity[count-1];for(let i=count-1;i>=0;i--){parity[i]=mul(v,factors[i]);if(i>0)parity[i]^=parity[i-1];}}
  return parity.reverse();
}
function generator(count){let g=[1];for(let i=0;i<count;i++){const root=gfExp[i+1],next=new Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){next[j]^=g[j];next[j+1]^=mul(g[j],root);}g=next;}return g.slice(1).reverse();
}
function placement(words,inner){const grid=Array.from({length:inner},()=>Array(inner).fill(-1));let ptr=0;
  function bit(row,col,val){if(row<0){row+=inner;col+=4-((inner+4)%8);}if(col<0){col+=inner;row+=4-((inner+4)%8);}if(row<0||row>=inner||col<0||col>=inner)throw Error('Ошибка размещения');grid[row][col]=val;}
  function place(points){if(ptr>=words.length)throw Error('Ошибка вместимости матрицы');const value=words[ptr++];points.forEach(([r,c],i)=>bit(r,c,(value>>(7-i))&1));}
  function utah(row,col){place([[row-2,col-2],[row-2,col-1],[row-1,col-2],[row-1,col-1],[row-1,col],[row,col-2],[row,col-1],[row,col]]);}
  function corner1(){place([[inner-1,0],[inner-1,1],[inner-1,2],[0,inner-2],[0,inner-1],[1,inner-1],[2,inner-1],[3,inner-1]]);}
  function corner2(){place([[inner-3,0],[inner-2,0],[inner-1,0],[0,inner-4],[0,inner-3],[0,inner-2],[0,inner-1],[1,inner-1]]);}
  function corner3(){place([[inner-3,0],[inner-2,0],[inner-1,0],[0,inner-2],[0,inner-1],[1,inner-1],[2,inner-1],[3,inner-1]]);}
  function corner4(){place([[inner-1,0],[inner-1,inner-1],[0,inner-3],[0,inner-2],[0,inner-1],[1,inner-3],[1,inner-2],[1,inner-1]]);}
  let row=4,col=0;
  do{if(row===inner&&col===0)corner1();if(row===inner-2&&col===0&&inner%4!==0)corner2();if(row===inner-2&&col===0&&inner%8===4)corner3();if(row===inner+4&&col===2&&inner%8===0)corner4();do{if(row<inner&&col>=0&&grid[row][col]<0)utah(row,col);row-=2;col+=2;}while(row>=0&&col<inner);row++;col+=3;do{if(row>=0&&col<inner&&grid[row][col]<0)utah(row,col);row+=2;col-=2;}while(row<inner&&col>=0);row+=3;col++;}while(row<inner||col<inner);
  if(grid[inner-1][inner-1]<0){grid[inner-1][inner-1]=1;grid[inner-2][inner-2]=1;}return grid;
}
function matrix(text){let encoded=asciiCodewords(text,null);const symbol=SYMBOLS.find(s=>encoded.length<=s.capacity);if(!symbol)throw Error('Данные слишком длинные для DataMatrix ECC200.');encoded=asciiCodewords(text,symbol.capacity);const inner=symbol.size-2*symbol.regions,words=encoded.concat(ecc(encoded,symbol.ecc)),raw=placement(words,inner),out=Array.from({length:symbol.size},()=>Array(symbol.size).fill(0));const regionSize=inner/symbol.regions;for(let ry=0;ry<symbol.regions;ry++)for(let rx=0;rx<symbol.regions;rx++){const Y=ry*(regionSize+2),X=rx*(regionSize+2);for(let j=0;j<regionSize+2;j++)for(let i=0;i<regionSize+2;i++){let b;if(j===0)b=(i+1)%2;else if(j===regionSize+1)b=1;else if(i===0)b=1;else if(i===regionSize+1)b=j%2;else b=raw[ry*regionSize+j-1][rx*regionSize+i-1];out[Y+j][X+i]=b;}}return out;}

function draw(canvas,data,moduleSize,quiet){const grid=matrix(data),p=Math.max(1,moduleSize|0),q=Math.max(1,quiet|0);
 const size=grid.length;canvas.width=canvas.height=(size+2*q)*p;const ctx=canvas.getContext('2d',{alpha:false});ctx.imageSmoothingEnabled=false;
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#000000';
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(grid[y][x])ctx.fillRect((x+q)*p,(y+q)*p,p,p);
 return canvas;
}
global.OfflineGS1DM={draw,matrix,symbolSize:text=>matrix(text).length};
})(typeof window!=='undefined'?window:globalThis);
