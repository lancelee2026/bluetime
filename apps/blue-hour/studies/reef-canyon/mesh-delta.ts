// Decode the same 16-bit attributes and indices used by the source meshes.
export function decodeMeshDelta(encoded:string,vertices:number,width:number,indices:number){
  const raw=atob(encoded);
  const output=new ArrayBuffer((vertices*width+indices)*2);
  const view=new DataView(output);
  let offset=0;

  function series(count:number,start:number,stride:number,signed:boolean){
    let last=0;
    for(let i=0;i<count;i++){
      let value=0,shift=0,byte;
      do{
        if(offset>=raw.length||shift>14)throw new Error('Invalid packed reef mesh');
        byte=raw.charCodeAt(offset++);
        value|=(byte&127)<<shift;
        shift+=7;
      }while(byte&128);
      last+=(value>>>1)^-(value&1);
      if(signed)view.setInt16((start+i*stride)*2,last,true);
      else view.setUint16((start+i*stride)*2,last,true);
    }
  }

  for(let channel=0;channel<width;channel++)series(vertices,channel,width,true);
  series(indices,vertices*width,1,false);
  if(offset!==raw.length)throw new Error('Unexpected packed reef mesh size');
  return view;
}
