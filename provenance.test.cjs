'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const P=require('./provenance.js');
test('hash all source bytes including a final partial chunk',async()=>{
 const bytes=new Uint8Array(4*1024*1024+13);bytes[0]=31;bytes[bytes.length-1]=203;
 const progress=[];
 const digest=await P.videoHash(new Blob([bytes]),()=>false,x=>progress.push(x));
 assert.equal(digest,crypto.createHash('sha256').update(bytes).digest('hex'));
 assert.deepEqual(progress,[99,100]);
 assert.equal(await P.videoHash(new Blob([bytes]),()=>true),null);
});
test('metadata captures loaded commit and actual time range only once',()=>{
 let id='a'.repeat(40);
 const start=new Date('2026-12-25T04:23:45.123+09:00'),end=new Date(start.getTime()+3210);
 const finish=P.begin(id,start);
 id='b'.repeat(40);
 const row=finish('c'.repeat(64),end);
 assert.equal(row.length,P.fields.length);
 assert.equal(row[0],P.algorithmVersion);assert.equal(row[1],'a'.repeat(40));
 assert.equal(Date.parse(row[2]),start.getTime());assert.equal(Date.parse(row[3]),end.getTime());
 assert.equal(row[4],'c'.repeat(64));assert.ok(Object.isFrozen(row));
});
test('unavailable revision is explicit and an incomplete digest cannot be exported',()=>{
 for(const id of [undefined,'abc1234','preview','g'.repeat(40)])assert.equal(P.begin(id)('a'.repeat(64))[1],'未取得');
 assert.throws(()=>P.begin()('123'));
});
