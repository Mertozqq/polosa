export type DeliveryState='draft'|'scheduled'|'sending'|'published'|'changing'|'failed'|'uncertain'|'deleted'
export type Delivery={
  channelId:string;state:DeliveryState;publishedAt:Date|null;remoteId:string|number|null
  remoteUrl:string|null;remoteAttachment?:string|null;problem:string|null;text?:string
}

export function draftDelivery(channelId:string):Delivery {
  return {channelId,state:'draft',publishedAt:null,remoteId:null,remoteUrl:null,problem:null}
}

export function activeDeliveries<T extends {state:DeliveryState}>(deliveries:T[]) {
  return deliveries.filter(delivery=>delivery.state!=='deleted')
}

export function deliveryState(deliveries:Delivery[]):DeliveryState|'partial' {
  const active=activeDeliveries(deliveries)
  if(!active.length)return deliveries.length?'deleted':'draft'
  if(active.every(item=>item.state===active[0].state))return active[0].state
  if(active.some(item=>item.state==='scheduled'))return 'scheduled'
  return 'partial'
}

