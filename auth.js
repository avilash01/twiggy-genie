import bcrypt from 'bcrypt';
import {randomBytes,randomUUID,createHash} from 'node:crypto';

const TTL=24*60*60*1000;
const digest=token=>createHash('sha256').update(token).digest('hex');
export class AuthError extends Error {
  constructor(message='Authentication required'){super(message);this.status=401;}
}
export function createAuth(store,defaultProfile){
  const dummyHash=bcrypt.hash(randomBytes(32),12);
  const issue=userId=>{
    const token=randomBytes(32).toString('base64url'),expires=Date.now()+TTL;
    store.issueToken(digest(token),userId,expires);
    return {token,expires_at:expires};
  };
  const emailOf=value=>{
    const email=String(value??'').trim().toLowerCase();
    if(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Enter a valid email address.');
    return email;
  };
  const passwordOf=value=>{
    if(typeof value!=='string'||value.length<12||Buffer.byteLength(value)>72)
      throw Error('Password must be at least 12 characters and at most 72 bytes.');
    return value;
  };
  const authenticate=header=>{
    const match=typeof header==='string'&&/^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header);
    if(!match)throw new AuthError();
    const tokenDigest=digest(match[1]),userId=store.tokenUser(tokenDigest);
    if(!userId)throw new AuthError('Invalid or expired token');
    return {userId,tokenDigest};
  };
  return {
    async register(emailValue,passwordValue){
      const email=emailOf(emailValue),password=passwordOf(passwordValue);
      const hash=await bcrypt.hash(password,12),id=randomUUID();
      try{store.createUser(id,email,hash,defaultProfile());}
      catch(e){if(String(e.message).includes('UNIQUE'))throw Error('Email is already registered.');throw e;}
      return issue(id);
    },
    async login(emailValue,passwordValue){
      let email,password;
      try{email=emailOf(emailValue);password=passwordOf(passwordValue);}catch{throw new AuthError('Invalid email or password');}
      const user=store.userByEmail(email);
      // Unknown accounts still perform a bcrypt comparison.
      const hash=user?.password_hash??await dummyHash;
      const ok=await bcrypt.compare(password,hash);
      if(!user||!ok)throw new AuthError('Invalid email or password');
      return issue(user.id);
    },
    authenticate,
    logout(header){const {tokenDigest}=authenticate(header);store.revokeToken(tokenDigest);}
  };
}
