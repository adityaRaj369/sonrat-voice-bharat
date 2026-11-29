#!/usr/bin/env python3
"""Read-only production triage. Prints no secret values or caller transcripts."""
import json, subprocess, sys
PROJECT='sonrat-prod'; REGION='asia-south1'
def gc(*args):
 return json.loads(subprocess.check_output(['gcloud', *args, '--project='+PROJECT, '--format=json'],text=True))
try:
 for service in ['sonrat-api','sonrat-worker','sonrat-voice-runtime']:
  doc=gc('run','services','describe',service,'--region='+REGION)
  template=doc['spec']['template']; spec=template['spec']; annotations=template['metadata'].get('annotations',{})
  print(json.dumps({'service':service,'ready':doc['status'].get('conditions'),'traffic':doc['status'].get('traffic'),'timeout':spec.get('timeoutSeconds'),'concurrency':spec.get('containerConcurrency'),'minInstances':annotations.get('autoscaling.knative.dev/minScale'),'maxInstances':annotations.get('autoscaling.knative.dev/maxScale'),'continuousCpu':annotations.get('run.googleapis.com/cpu-throttling')=='false','secretBindings':[{'name':e['name'],'secret':e['valueFrom']['secretKeyRef']['name'],'version':e['valueFrom']['secretKeyRef']['key']} for e in spec['containers'][0].get('env',[]) if 'secretKeyRef' in e.get('valueFrom',{})]}))
  for traffic in doc['status'].get('traffic',[]):
   if traffic.get('percent',0)>0:
    revision=gc('run','revisions','describe',traffic['revisionName'],'--region='+REGION)
    print(json.dumps({'servingRevision':traffic['revisionName'],'digest':revision['status'].get('imageDigest'),'ready':revision['status'].get('conditions')}))
 logs=gc('logging','read','resource.type="cloud_run_revision" resource.labels.service_name="sonrat-voice-runtime" (severity>=ERROR OR jsonPayload.msg="AI provider closed the session" OR jsonPayload.msg="VoiceLink stream rejected")','--freshness=2h','--limit=30')
 for entry in logs:
  payload=entry.get('jsonPayload',{})
  print(json.dumps({'timestamp':entry.get('timestamp'),'revision':entry.get('resource',{}).get('labels',{}).get('revision_name'),'severity':entry.get('severity'),'message':payload.get('msg'),'reason':payload.get('reason'),'callId':payload.get('callId')}))
except subprocess.CalledProcessError:
 sys.exit('GCP triage could not authenticate or reach Google APIs; no production changes were made.')
