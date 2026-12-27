import {readFile} from "node:fs/promises";
import path from "node:path";

const files=new Set(["restaurants.csv","dishes.csv"]);

export async function GET(_request:Request,{params}:{params:Promise<{file:string}>}){
  const {file}=await params;
  if(!files.has(file))return new Response("Not found",{status:404});
  const contents=await readFile(path.join(process.cwd(),"public","datasets",file));
  return new Response(contents,{
    headers:{
      "Content-Type":"text/csv; charset=utf-8",
      "Content-Disposition":`attachment; filename="${file}"`,
      "Cache-Control":"public, max-age=3600, s-maxage=86400",
      "X-Content-Type-Options":"nosniff",
    },
  });
}
