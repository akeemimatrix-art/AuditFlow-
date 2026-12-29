export function timingSafeEqual(expected:string,supplied:string):boolean{
  if(!expected||!supplied||expected.length!==supplied.length)return false;
  let difference=0;
  for(let i=0;i<expected.length;i++)difference|=expected.charCodeAt(i)^supplied.charCodeAt(i);
  return difference===0;
}
