#!/usr/bin/env python3
"""Exercise production tool persistence in an isolated, unassigned verification tenant.
No carrier or WhatsApp account is attached. Fixtures are retained and soft-hidden.
"""
import argparse, json, subprocess, uuid, urllib.request, urllib.error
import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb
p=argparse.ArgumentParser();p.add_argument('--api-url',required=True);a=p.parse_args()
def sec(name): return subprocess.check_output(['gcloud','secrets','versions','access','latest','--secret='+name,'--project=sonrat-prod'],text=True).strip()
token=sec('INTERNAL_SERVICE_TOKEN');database=sec('DATABASE_URL')
def uid():return str(uuid.uuid4())
org,agent,version,contact,product= [uid() for _ in range(5)]
connection=psycopg.connect(database,autocommit=True,connect_timeout=15)
q=connection.cursor()
def insert(table, values):
 q.execute(sql.SQL('INSERT INTO {} ({}) VALUES ({})').format(sql.Identifier(table),sql.SQL(',').join(map(sql.Identifier,values)),sql.SQL(',').join(sql.Placeholder() for _ in values)),list(values.values()))
def call():
 identifier=uid();insert('Call',{'id':identifier,'organizationId':org,'agentId':agent,'agentVersionId':version,'contactId':contact,'provider':'verification','direction':'INBOUND','status':'AI_ACTIVE','metadata':Jsonb({'verification':True}),'updatedAt':datetime.now(timezone.utc)})
 return identifier
def tool(call_id,name,args,key=None,expected=200):
 payload=json.dumps({'args':args,'idempotencyKey':key or 'verify:'+uid()}).encode()
 req=urllib.request.Request(a.api_url.rstrip('/')+'/internal/voice/calls/'+call_id+'/tools/'+name,data=payload,headers={'authorization':'Bearer '+token,'content-type':'application/json'})
 try:
  with urllib.request.urlopen(req,timeout=45) as r:status,body=r.status,json.load(r)
 except urllib.error.HTTPError as e:status,body=e.code,json.load(e)
 if status!=expected:raise RuntimeError(name+' returned '+str(status)+': '+json.dumps(body))
 return body.get('result',body)
from datetime import datetime,timezone
now=datetime.now(timezone.utc)
created=False
try:
 q.execute('SELECT config,"systemPrompt" FROM "AgentVersion" WHERE id=%s',('41ff3710-6ee9-457d-8d57-aaa71c6f499b',));cfg,prompt=q.fetchone()
 cfg['general']['purpose']='hybrid';cfg['tools']['enabledTools']=['create_ticket','get_ticket','search_products','add_to_cart','get_cart','confirm_order','cancel_order','create_lead']
 insert('Organization',{'id':org,'name':'Sonrat deployment verification (isolated)','slug':'verify-'+org,'updatedAt':now});created=True
 insert('Agent',{'id':agent,'organizationId':org,'name':'Verification only','status':'PUBLISHED','activeVersionId':version,'updatedAt':now})
 insert('AgentVersion',{'id':version,'organizationId':org,'agentId':agent,'versionNumber':1,'status':'ACTIVE','config':Jsonb(cfg),'systemPrompt':prompt,'updatedAt':now})
 insert('Contact',{'id':contact,'organizationId':org,'name':'Deployment verification','rawPhone':'+919661048610','normalizedPhone':'+919661048610','updatedAt':now})
 insert('CompanyProduct',{'id':product,'organizationId':org,'agentId':agent,'sku':'VERIFY-ONLY','name':'Verification item — do not fulfil','priceMinor':100,'stock':5,'updatedAt':now})
 q.execute('SELECT count(*) FROM "WhatsAppConnection" WHERE "organizationId"=%s',(org,));assert q.fetchone()[0]==0
 c=call();args={'subject':'Verification only — no action needed','description':'Deployment verification of ticket persistence and idempotency','priority':'low'};key='verify-ticket:'+uid()
 t=tool(c,'create_ticket',args,key);again=tool(c,'create_ticket',args,key);assert t['ticketId']==again['ticketId']
 q.execute('SELECT count(*) FROM "SupportTicket" WHERE "organizationId"=%s AND "callId"=%s',(org,c));assert q.fetchone()[0]==1
 print('TOOL_CHECK ticket_creation_and_idempotency PASS',flush=True)
 c=call();tool(c,'add_to_cart',{'productId':product,'quantity':1})
 tool(c,'confirm_order',{'customerConfirmed':False},expected=400)
 q.execute('SELECT stock FROM "CompanyProduct" WHERE id=%s',(product,));assert q.fetchone()[0]==5
 o=tool(c,'confirm_order',{'customerConfirmed':True,'customerName':'Verification only','customerPhone':'+919661048610','deliveryAddress':'Software verification only — do not fulfil','paymentMethod':'verification-no-payment','confirmationSummary':'One verification item, quantity one, total INR 1, test address, no actual payment or fulfilment'})
 q.execute('SELECT id,status FROM "CompanyOrder" WHERE "organizationId"=%s AND "callId"=%s',(org,c));order_id,status=q.fetchone();order_id=str(order_id);assert status=='confirmed'
 tool(c,'cancel_order',{'orderId':order_id,'reason':'Verification finished'})
 q.execute('SELECT stock FROM "CompanyProduct" WHERE id=%s',(product,));assert q.fetchone()[0]==5
 print('TOOL_CHECK order_confirmation_consent_stock_and_cancellation PASS',flush=True)
 for disposition,expected in [('interested','INTERESTED'),('not_interested','NOT_INTERESTED'),('callback_requested','CALLBACK_REQUESTED')]:
  c=call();tool(c,'create_lead',{'status':disposition,'notes':'Explicit disposition supplied by verification fixture'})
  q.execute('SELECT outcome FROM "Call" WHERE id=%s',(c,));assert q.fetchone()[0]==expected
  print('TOOL_CHECK disposition_'+disposition+' PASS',flush=True)
 print('TOOL_CHECK ALL_PASS isolated_tenant='+org,flush=True)
finally:
 if created:
  q.execute('UPDATE "CompanyOrder" SET status=\'cancelled\',"updatedAt"=now() WHERE "organizationId"=%s',(org,))
  q.execute('UPDATE "SupportTicket" SET status=\'resolved\',"updatedAt"=now() WHERE "organizationId"=%s',(org,))
  q.execute('UPDATE "CompanyProduct" SET "isActive"=false,"updatedAt"=now() WHERE "organizationId"=%s',(org,))
  q.execute('UPDATE "Call" SET status=\'COMPLETED\',"endedAt"=now(),"updatedAt"=now() WHERE "organizationId"=%s',(org,))
  q.execute('UPDATE "Organization" SET "deletedAt"=now(),"updatedAt"=now() WHERE id=%s',(org,))
 connection.close()
