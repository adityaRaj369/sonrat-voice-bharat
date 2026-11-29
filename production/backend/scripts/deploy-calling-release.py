#!/usr/bin/env python3
"""Stage immutable Cloud Run revisions, then explicitly promote verified images.

Uses existing service configuration so IAM/network settings are preserved. Never
trust a service template as evidence of which image is actually serving traffic.
"""
import argparse, json, re, subprocess, pathlib
p=argparse.ArgumentParser()
p.add_argument('--release', required=True)
p.add_argument('--project', default='sonrat-prod')
p.add_argument('--region', default='asia-south1')
p.add_argument('--api-image', required=True)
p.add_argument('--worker-image', required=True)
p.add_argument('--voice-image', required=True)
p.add_argument('--services', nargs='+', choices=['sonrat-api','sonrat-worker','sonrat-voice-runtime'], default=['sonrat-api','sonrat-worker','sonrat-voice-runtime'])
p.add_argument('--voice-max-instances', type=int, default=10, help='Choose only after verifying carrier and AI quota; concurrency remains 8')
p.add_argument('--promote', action='store_true')
a=p.parse_args()
if not 1 <= a.voice_max_instances <= 125: p.error('voice max instances must be 1..125 (up to 1000 configured stream slots, not verified capacity)')
if not re.fullmatch('[a-z0-9-]{1,25}',a.release): p.error('release must be lowercase, <=25 characters')
def gc(*args):
 return subprocess.check_output(['gcloud',*args,'--project='+a.project,'--region='+a.region,'--format=json'],text=True)
def get_service(service): return json.loads(gc('run','services','describe',service))
for service,image in [('sonrat-api',a.api_image),('sonrat-worker',a.worker_image),('sonrat-voice-runtime',a.voice_image)]:
 if service not in a.services: continue
 if not re.fullmatch(r'asia-south1-docker\.pkg\.dev/sonrat-qa/sonrat-qa/'+service+r'@sha256:[a-f0-9]{64}',image): p.error('exact approved registry digest required: '+service)
 name=service+'-'+a.release
 current=get_service(service)
 if not a.promote:
  doc={k:current[k] for k in ('apiVersion','kind','spec')}
  doc['metadata']={k:v for k,v in current['metadata'].items() if k in ('name','namespace','annotations','labels')}
  template=doc['spec']['template'];template['metadata']['name']=name
  ann=template['metadata'].setdefault('annotations',{})
  ann.update({'autoscaling.knative.dev/minScale':'1','run.googleapis.com/cpu-throttling':'false','run.googleapis.com/startup-cpu-boost':'true'})
  container=template['spec']['containers'][0];container['image']=image
  if service=='sonrat-voice-runtime':
   template['spec']['containerConcurrency']=8
   ann['autoscaling.knative.dev/maxScale']=str(a.voice_max_instances)
   env=container.setdefault('env',[])
   if not any(x['name']=='GEMINI_LIVE_MODEL' for x in env): env.append({'name':'GEMINI_LIVE_MODEL','valueFrom':{'secretKeyRef':{'name':'GEMINI_LIVE_MODEL','key':'latest'}}})
  # Keep the existing named serving revision at 100%; stage only on a tag.
  old=[dict(t) for t in current['status']['traffic'] if t.get('percent',0)>0]
  for t in old:
   for k in list(t):
    if k not in ('revisionName','percent'): t.pop(k)
  doc['spec']['traffic']=old+[{'latestRevision':True,'percent':0,'tag':'calling-verify'}]
  path=pathlib.Path('/tmp/'+name+'.json');path.write_text(json.dumps(doc))
  gc('run','services','replace',str(path),'--quiet')
 revision=json.loads(gc('run','revisions','describe',name))
 if revision['status'].get('imageDigest')!=image: raise SystemExit('Revision image mismatch: '+service)
 if not any(c.get('type')=='Ready' and c.get('status')=='True' for c in revision['status'].get('conditions',[])): raise SystemExit('Revision not ready: '+service)
 if a.promote:
  gc('run','services','update-traffic',service,'--to-revisions='+name+'=100','--quiet')
  served=get_service(service)['status']['traffic']
  if sum(t.get('percent',0) for t in served if t.get('revisionName')==name)!=100: raise SystemExit('Traffic mismatch: '+service)
 print(json.dumps({'service':service,'revision':name,'digest':image,'promoted':a.promote,'tags':get_service(service)['status']['traffic']}))
