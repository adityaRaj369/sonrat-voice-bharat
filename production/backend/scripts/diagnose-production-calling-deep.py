#!/usr/bin/env python3
"""Bounded read-only triage: recent failures, safe secret checks and call records.
Run in an authenticated terminal. No deployment, route mutation or outbound call.
"""
import json,os,pathlib,re,subprocess,urllib.request,urllib.error
P='sonrat-prod';ROOT=pathlib.Path(__file__).resolve().parents[1]
private=[]
def clean(value):
 text=json.dumps(value,default=str)
 for secret in private:
  if secret:text=text.replace(secret,'[REDACTED]')
 text=re.sub(r'(?i)([?&](?:key|token|password|secret)=)[^&\s"\\]+',r'\1[REDACTED]',text)
 text=re.sub(r'\+?91[6-9]\d{9}','[PHONE]',text)
 return json.loads(text)
def emit(section,value):print(json.dumps({'section':section,'data':clean(value)},default=str),flush=True)
def gc(*args):return json.loads(subprocess.check_output(['gcloud',*args,'--project='+P,'--format=json'],text=True,timeout=120))
def secret(name):
 value=subprocess.check_output(['gcloud','secrets','versions','access','latest','--secret='+name,'--project='+P],text=True,timeout=45).strip();private.append(value);return value
checks={'AI_PROVIDER':'gemini','MOCK_AI':'false','MOCK_TELEPHONY':'false','VOICELINK_ENABLED':'true','VOICELINK_CALLING_ENABLED':'true','API_INTERNAL_BASE_URL':'https://sonrat-api-jmnxkqhhia-el.a.run.app/internal','VOICE_RUNTIME_URL':'https://sonrat-voice-runtime-jmnxkqhhia-el.a.run.app','VOICELINK_PUBLIC_API_URL':'https://sonrat-api-jmnxkqhhia-el.a.run.app','VOICELINK_PUBLIC_VOICE_URL':'https://sonrat-voice-runtime-jmnxkqhhia-el.a.run.app'}
for name,expected in checks.items():
 try:
  value=secret(name);emit('secret_check',{'name':name,'matchesExpected':value.rstrip('/')==expected})
 except Exception as error:emit('secret_check',{'name':name,'error':str(error)})
try:
 key=secret('GEMINI_API_KEY');model=secret('GEMINI_LIVE_MODEL');private.remove(model)
 request=urllib.request.Request('https://generativelanguage.googleapis.com/v1beta/models/'+model,headers={'x-goog-api-key':key})
 try:
  with urllib.request.urlopen(request,timeout=20) as response:metadata=json.load(response);emit('gemini_model',{'model':model,'status':response.status,'methods':metadata.get('supportedGenerationMethods')})
 except urllib.error.HTTPError as error:emit('gemini_model',{'model':model,'status':error.code,'error':error.read().decode()[:1500]})
except Exception as error:emit('gemini_model',{'error':str(error)})
# Pino level 40/50/60 does not always map to Cloud Logging severity; inspect both.
filters=[
 ('voice_failures','resource.type="cloud_run_revision" resource.labels.service_name="sonrat-voice-runtime" (jsonPayload.level>=40 OR severity>=WARNING OR jsonPayload.msg="VoiceLink first audio sent" OR jsonPayload.msg="VoiceLink media start received" OR jsonPayload.msg="VoiceLink bootstrap ready")',120),
 ('api_failures','resource.type="cloud_run_revision" resource.labels.service_name="sonrat-api" (jsonPayload.level>=40 OR severity>=WARNING OR httpRequest.status>=400)',60),
 ('media_requests','resource.type="cloud_run_revision" resource.labels.service_name="sonrat-voice-runtime" httpRequest.requestUrl:"/ws/voicelink"',30),
]
for section,query,limit in filters:
 try:
  rows=gc('logging','read',query,'--freshness=24h','--limit='+str(limit))
  emit(section+'_count',len(rows))
  for entry in rows:
   payload=entry.get('jsonPayload',{});error=payload.get('err') or payload.get('error');http=entry.get('httpRequest',{})
   emit(section,{'time':entry.get('timestamp'),'revision':entry.get('resource',{}).get('labels',{}).get('revision_name'),'level':payload.get('level'),'message':payload.get('msg'),'reason':payload.get('reason'),'callId':payload.get('callId'),'providerCallSid':payload.get('providerCallSid'),'streamSid':payload.get('streamSid'),'firstAudioMs':payload.get('firstAudioMs'),'bootstrapMs':payload.get('bootstrapMs'),'code':payload.get('code'),'error':error,'text':entry.get('textPayload','')[:1200],'httpStatus':http.get('status'),'latency':http.get('latency')})
 except Exception as error:emit(section,{'error':str(error)})
try:
 database=secret('DATABASE_URL');env=os.environ.copy();env.update({'DATABASE_URL':database,'DATABASE_CONNECTION_LIMIT':'2','NODE_ENV':'production'})
 script=r'''
import {db} from './database/dist/index.js';
const organizationId='73b2a8b4-8773-4799-9246-fbdaf8a9c0f7';
try {
 const calls=await db.call.findMany({where:{organizationId},orderBy:{createdAt:'desc'},take:15,select:{id:true,providerCallId:true,status:true,direction:true,createdAt:true,connectedAt:true,endedAt:true,durationSeconds:true,outcome:true,failureReason:true,agentVersionId:true}});
 const active=await db.call.groupBy({by:['status'],where:{organizationId,endedAt:null},_count:true});
 const agents=await db.agent.findMany({where:{organizationId,deletedAt:null},select:{id:true,status:true,activeVersionId:true,versions:{where:{status:'ACTIVE'},select:{id:true,config:true}}}});
 const phones=await db.phoneNumber.findMany({where:{organizationId,isActive:true},select:{id:true,inboundAgentId:true,provider:true}});
 console.log(JSON.stringify({calls,active,phones,agents:agents.map(agent=>({...agent,versions:agent.versions.map(v=>({id:v.id,languages:v.config?.languages,purpose:v.config?.general?.purpose,purposes:v.config?.general?.purposes,enabledTools:v.config?.tools?.enabledTools}))}))}));
} finally {await db.$disconnect()}
'''
 result=subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,env=env,capture_output=True,text=True,timeout=60)
 if result.returncode:emit('database_error',{'stderr':result.stderr[:1800],'stdout':result.stdout[:1800]})
 else:
  for line in result.stdout.splitlines():
   try:emit('database',json.loads(line))
   except ValueError:pass
except Exception as error:emit('database_error',str(error))
emit('complete',{'productionChangesMade':False})
