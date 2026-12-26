const products=require('./products.json');
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const shipping={retirada:0,padrao:1990,expresso:3990};
function validate(body){
 if(!body || !uuid.test(body.requestId||'') || !Object.hasOwn(shipping,body.shipping) || !['pix-demo','cartao-demo'].includes(body.payment) || body.ack!==true || !Array.isArray(body.cart) || !body.cart.length || body.cart.length>12) throw Error('INVALID');
 const keys=new Set();let count=0,subtotal=0;
 const items=body.cart.map(r=>{
  if(!r||!Object.hasOwn(products,r.id)||!Number.isInteger(r.size)||r.size<34||r.size>42||!Number.isInteger(r.qty)||r.qty<1||r.qty>9)throw Error('INVALID');
  const key=r.id+':'+r.size;if(keys.has(key))throw Error('INVALID');keys.add(key);
  count+=r.qty;subtotal+=r.qty*products[r.id].price;
  return {id:r.id,name:products[r.id].name,size:r.size,qty:r.qty,price:products[r.id].price};
 });
 if(count>18)throw Error('INVALID');
 return {requestId:body.requestId,shipping:body.shipping,payment:body.payment,count,subtotal,shippingCost:shipping[body.shipping],total:subtotal+shipping[body.shipping],items};
}
function inventory(orders){
 const stock={};for(const id of Object.keys(products))for(let size=34;size<=42;size++)stock[id+':'+size]=12;
 for(const order of orders)for(const row of order.items)stock[row.id+':'+row.size]-=row.qty;
 return stock;
}
module.exports={uuid,validate,inventory};
