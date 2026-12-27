import assert from 'node:assert/strict'
import test from 'node:test'
process.env.PORT='0'
process.env.DB_FILE=':memory:'
const {server}=await import('./server.mjs')
const url='http://127.0.0.1:'+server.address().port
async function request(body,status=200){
  const response=await fetch(url+'/api',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  assert.equal(response.status,status)
  return response.json()
}
test('Local API and database',async t=>{
  t.after(()=>server.close())
  const page=await (await fetch(url)).text()
  new Function(page.split('<script>')[1].split('</script>')[0])
  await request({},400)
  await request({action:'create',company:'North',owner:'Sara',amount:-1},400)
  const result=await request({action:'create',company:'North',owner:'Sara',amount:12000})
  const id=result.deals[0].id
  await request({action:'move',id,stage:'Won'})
  const saved=await request()
  assert.equal(saved.deals[0].stage,'Won')
  assert.equal(saved.history.length,2)
})
