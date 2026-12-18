// Weapon slots and arcade balance. All players spawn with the same loadout.
export const guns=[
  {key:'carbine',name:'M4A1',mode:'OTOMATİK',mag:30,reserve:120,pack:60,reload:1.78,cycle:.111,spread:.004,damage:37,hull:17,range:145,aim:52,kick:1},
  {key:'mp5',name:'MP5',mode:'OTOMATİK',mag:32,reserve:160,pack:64,reload:1.49,cycle:.077,spread:.012,damage:29,hull:10,range:85,aim:56,kick:.77},
  {key:'m870',name:'M870',mode:'POMPALI',mag:7,reserve:35,pack:14,reload:2.38,cycle:.79,spread:.115,damage:26,hull:9,range:42,aim:59,kick:2.35},
  {key:'awm',name:'AWM',mode:'DÜRBÜNLÜ',mag:5,reserve:25,pack:10,reload:2.67,cycle:1.15,spread:.049,damage:185,hull:94,range:340,aim:16,kick:2.7}
]
export function arsenal(){
  return guns.map(g=>({ammo:g.mag,stock:g.reserve,semi:false}))
}
export function selectGun(p,index){
  if(!guns[index]||p.slot===index||p.vid)return false
  p.inventory[p.slot]={ammo:p.ammo,stock:p.stock,semi:p.semi}
  Object.assign(p,p.inventory[index])
  p.slot=index;p.reload=0;p.cool=.32
  return true
}
export function resupply(p,kind){
  for(const [i,g] of guns.entries()){
    const target=i===p.slot?p:p.inventory[i]
    const bonus=kind==='post'?1.5:1
    target.stock=Math.min(g.reserve*2,Math.max(kind==='rest'?Math.ceil(g.reserve*.66):0,target.stock+Math.ceil(g.pack*bonus)))
  }
}