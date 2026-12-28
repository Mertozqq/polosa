import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Db } from 'mongodb'
import { fail } from '../common.js'
const derive = promisify(scrypt)
const hash = (value:string) => createHash('sha256').update(value).digest('hex')
const invalid = () => fail('Неверный email или пароль',401)

export async function accountModel(db:Db) {
  const accounts=db.collection<{_id:string; email:string; salt:string; digest:string}>('accounts')
  const sessions=db.collection<{_id:string; owner:string; expires:Date}>('workspace_sessions')
  await sessions.createIndex({expires:1},{expireAfterSeconds:0})
  const dummySalt=randomBytes(16).toString('hex')
  return {
    async authenticate(email:unknown,password:unknown,register:boolean) {
      if(typeof email!=='string'||typeof password!=='string'||password.length>128||email.length>254) return invalid()
      const normalized=email.trim().toLowerCase()
      if(!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(normalized))fail('Введите действительный email')
      if(register&&password.length<10)fail('Пароль должен содержать минимум 10 символов')
      const known=await accounts.findOne({_id:normalized})
      const salt=known?.salt??(register?randomBytes(16).toString('hex'):dummySalt)
      const digest=await derive(password,salt,64) as Buffer
      if(register) {
        if(known)fail('Этот email уже зарегистрирован',409)
        try{await accounts.insertOne({_id:normalized,email:normalized,salt,digest:digest.toString('hex')})}
        catch(e){if((e as {code?:number}).code===11000)fail('Этот email уже зарегистрирован',409);throw e}
      } else if (!known || !timingSafeEqual(digest,Buffer.from(known.digest,'hex'))) return invalid()
      const token=randomBytes(32).toString('hex')
      await sessions.insertOne({_id:hash(token),owner:normalized,expires:new Date(Date.now()+8*3600000)})
      return token
    },
    async owner(token:unknown) {
      if(typeof token!=='string'||!token)return null
      return (await sessions.findOne({_id:hash(token),expires:{$gt:new Date()}}))?.owner??null
    },
    async logout(token:unknown) {
      if(typeof token==='string')await sessions.deleteOne({_id:hash(token)})
    }
  }
}

