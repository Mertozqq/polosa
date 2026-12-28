import { maxProvider } from './max.js'
import { telegramProvider } from './telegram.js'
import { vkProvider } from './vk.js'
import type { Channel } from '../models/workspace.js'
import type { Platform,Provider } from './provider.js'

export const providers:Record<Platform,Provider>={telegram:telegramProvider,max:maxProvider,vk:vkProvider}
export function destination(channel:Channel){
  return {...channel,chatId:channel.targetId??channel.chatId}
}

