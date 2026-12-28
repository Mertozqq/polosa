import { createCipheriv,createDecipheriv,createHash,randomBytes } from 'node:crypto'
import { requireEnv } from '../common.js'

const key=()=>createHash('sha256').update(requireEnv('CHANNEL_KEY')).digest()

export function seal(token:string) {
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key(),iv)
  const secret=Buffer.concat([cipher.update(token,'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),secret]).toString('base64')
}

export function unseal(value:string) {
  const bytes=Buffer.from(value,'base64')
  const decipher=createDecipheriv('aes-256-gcm',key(),bytes.subarray(0,12))
  decipher.setAuthTag(bytes.subarray(12,28))
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8')
}

