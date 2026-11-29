from reportlab.lib import colors
from reportlab.lib.colors import HexColor
from reportlab.pdfgen import canvas
from reportlab.lib.units import inch
from reportlab.pdfbase.pdfmetrics import stringWidth
from pathlib import Path

OUT=Path(__file__).resolve().parent.parent/'Sonrat-Voice-Bharat-Pitch-Deck.pdf'
W,H=13.333*inch,7.5*inch
BG=HexColor('#F7F7F2');INK=HexColor('#14251E');MUTED=HexColor('#617068');GREEN=HexColor('#173F31');MINT=HexColor('#C9F1D9');CORAL=HexColor('#E87055');LINE=HexColor('#DCE5DE')

def t(c,x,y,s,size=16,color=INK,font='Helvetica'):
 c.setFont(font,size);c.setFillColor(color);c.drawString(x,y,s)
def wrap(c,x,y,s,width,size=16,color=MUTED,lead=21,font='Helvetica'):
 words=s.split();line='';lines=[]
 for w in words:
  z=(line+' '+w).strip()
  if stringWidth(z,font,size)<=width:line=z
  else:lines.append(line);line=w
 if line:lines.append(line)
 for i,z in enumerate(lines):t(c,x,y-i*lead,z,size,color,font)
 return y-len(lines)*lead
def base(c,n,label):
 c.setFillColor(BG);c.rect(0,0,W,H,fill=1,stroke=0);c.setStrokeColor(LINE);c.line(.55*inch,.5*inch,W-.55*inch,.5*inch)
 t(c,.62*inch,.28*inch,'SONRAT',9,GREEN,'Helvetica-Bold');t(c,W-2.0*inch,.28*inch,label.upper(),8,MUTED,'Helvetica-Bold');t(c,W-.75*inch,.28*inch,f'{n:02d}',8,MUTED,'Helvetica-Bold')
def title(c,k,h,s):
 t(c,.72*inch,H-.82*inch,k.upper(),10,CORAL,'Helvetica-Bold');t(c,.72*inch,H-1.35*inch,h,30,INK,'Helvetica-Bold');wrap(c,.72*inch,H-1.75*inch,s,10.7*inch,14,MUTED,19)
def pill(c,x,y,s):
 w=stringWidth(s,'Helvetica-Bold',10)+24;c.setFillColor(MINT);c.roundRect(x,y,w,24,12,fill=1,stroke=0);t(c,x+12,y+7,s,10,GREEN,'Helvetica-Bold')
def cover(c):
 c.setFillColor(GREEN);c.rect(0,0,W,H,fill=1,stroke=0);c.setFillColor(MINT);c.circle(W-.9*inch,H-.8*inch,1.55*inch,fill=1,stroke=0);c.setFillColor(CORAL);c.circle(W-1.55*inch,H-1.25*inch,.34*inch,fill=1,stroke=0)
 t(c,.78*inch,H-.85*inch,'SONRAT',14,MINT,'Helvetica-Bold');t(c,.78*inch,H-2.2*inch,'Voice support',48,colors.white,'Helvetica-Bold');t(c,.78*inch,H-2.9*inch,'for Bharat',48,MINT,'Helvetica-Bold');wrap(c,.82*inch,H-3.6*inch,"The support workflow for India's multilingual small businesses.",7.1*inch,19,colors.white,27);pill(c,.82*inch,1.08*inch,'VC / pilot brief');t(c,.82*inch,.7*inch,'English  |  Hindi  |  Hinglish',11,HexColor('#B7DCC5'))
def problem(c):
 base(c,2,'Problem');title(c,'The problem','Customer conversations are fragmented',"A customer may call for support, reply on WhatsApp, ask about a product or respond to a sales campaign. Small teams still have to listen, interpret, copy details and decide what happens next.")
 for x,h,b in [(.85,'Customer friction','Long forms and typing create a barrier when speaking is easier.'),(4.75,'Team friction','Context gets lost across channels and follow-up depends on memory.'),(8.65,'Business cost','Slow or missed replies reduce trust and repeat purchase.')]:
  t(c,x*inch,3.35*inch,h,16,INK,'Helvetica-Bold');wrap(c,x*inch,2.95*inch,b,3.35*inch,14,MUTED,20)
 pill(c,.85*inch,1.35*inch,'Sonrat thesis: one conversation layer for the business')
def why(c):
 base(c,3,'Why Sonrat');title(c,'Why we built Sonrat','Businesses need one system after the customer speaks',"Existing tools split telephony, inboxes, CRM and commerce. Sonrat brings the conversation, business context, action and reporting into one multi-tenant workflow.")
 t(c,.9*inch,3.45*inch,'Customer access',13,CORAL,'Helvetica-Bold');wrap(c,.9*inch,3.05*inch,'Let customers speak naturally in their language instead of navigating a form.',3.4*inch,17,INK,24,'Helvetica-Bold')
 t(c,4.9*inch,3.45*inch,'Business action',13,CORAL,'Helvetica-Bold');wrap(c,4.9*inch,3.05*inch,'Turn every call or message into a ticket, lead, order, callback or follow-up.',3.4*inch,17,INK,24,'Helvetica-Bold')
 t(c,8.9*inch,3.45*inch,'Operating system',13,CORAL,'Helvetica-Bold');wrap(c,8.9*inch,3.05*inch,'Give teams one dashboard for agents, conversations, sales, support, commerce and analytics.',3.4*inch,17,INK,24,'Helvetica-Bold')
def solution(c):
 base(c,4,'Platform');title(c,'The product','Sonrat is the conversation layer for the business',"Companies configure AI agents for sales, inbound customer support and company operations. The runtime connects each conversation to authorized business tools and structured outcomes.")
 steps=[('01','Configure','Purpose, language, knowledge and tools.'),('02','Connect','VoiceLink calls, WhatsApp and the dashboard.'),('03','Act','Tickets, leads, carts, orders and callbacks.'),('04','Measure','Transcripts, evidence, reports and analytics.')]
 x=.85*inch
 for n,h,b in steps:t(c,x,2.45*inch,n,25,CORAL,'Helvetica-Bold');t(c,x,2.03*inch,h,17,INK,'Helvetica-Bold');wrap(c,x,1.7*inch,b,2.3*inch,12,MUTED,16);x+=3.02*inch
 c.setStrokeColor(MINT);c.setLineWidth(3);c.line(1.1*inch,3.0*inch,11.8*inch,3.0*inch)
def product(c):
 base(c,5,'Built product');title(c,'What we made','One platform, four operating workflows',"The current Sonrat application combines real-time voice runtime, server-side agent policy, structured business tools and an operator dashboard.")
 modules=[('VOICE AGENTS','Inbound support and outbound sales calls'),('SALES','Campaigns, lead qualification and reports'),('SUPPORT','AI-created tickets, assignment and resolution workflow'),('COMPANY AGENT','Catalog, cart, voice orders and customer follow-up'),('WHATSAPP','Inbox, templates and product/order messaging'),('CONTROL PLANE','Multi-tenant auth, permissions, taxonomy and analytics')]
 x=.9*inch;y=3.75*inch
 for i,(h,b) in enumerate(modules):
  xx=x+(i%3)*4.05*inch; yy=y-(i//3)*1.35*inch; t(c,xx,yy,h,11,CORAL,'Helvetica-Bold');wrap(c,xx,yy-.28*inch,b,3.25*inch,13,INK,17)
def icp(c):
 base(c,6,'Customer');title(c,'Customer and buyer','The first buyer is a growing SMB with a conversation load',"Start where the owner feels the pain directly and can approve a workflow change quickly.")
 for x,h,b in [(.9,'Retail and D2C','Orders, delivery, returns and product questions across phone and chat.'),(4.85,'Service businesses','Appointments, status updates and repeat questions that need follow-up.'),(8.8,'Support-led teams','A growing message load without a dedicated operations system.')]:
  t(c,x*inch,3.35*inch,h,17,INK,'Helvetica-Bold');wrap(c,x*inch,2.95*inch,b,3.3*inch,14,MUTED,20)
 pill(c,.9*inch,1.25*inch,'Pilot target: 5-10 businesses')
def market(c):
 base(c,7,'Market wedge');title(c,'Expansion path','One support workflow, many channels',"We deliberately start with a narrow wedge. The opportunity expands as the same ticket model connects more customer conversations and more business systems.")
 cols=[('Start','Voice support','Multilingual customer issue to ticket'),('Expand','Messaging','WhatsApp templates, follow-ups and status'),('Scale','Operations','CRM, analytics, human handoff and vertical workflows')]
 x=.9*inch
 for h,a,b in cols:
  c.setFillColor(colors.white);c.roundRect(x,1.35*inch,3.55*inch,2.9*inch,14,fill=1,stroke=0);t(c,x+.22*inch,3.78*inch,h,11,CORAL,'Helvetica-Bold');t(c,x+.22*inch,3.3*inch,a,18,INK,'Helvetica-Bold');wrap(c,x+.22*inch,2.88*inch,b,2.9*inch,13,MUTED,18);x+=3.95*inch
def model(c):
 base(c,8,'Business model');title(c,'Revenue design','Charge for the workflow, expand with usage',"Validate willingness to pay during pilots before locking pricing. The intended model combines a workspace subscription with usage-based communication add-ons.")
 rows=[('Pilot','Owner-led onboarding and measurable support outcomes'),('Core plan','Workspace subscription for ticketing, language and team handoff'),('Expansion','Voice, WhatsApp and telephony usage as volume grows')];y=3.62*inch
 for h,b in rows:c.setStrokeColor(LINE);c.line(.9*inch,y-.14*inch,12.1*inch,y-.14*inch);t(c,.9*inch,y,h,16,CORAL,'Helvetica-Bold');t(c,3.0*inch,y,b,14,INK);y-=.78*inch
 t(c,.9*inch,1.1*inch,'Metrics that unlock the next round',12,MUTED,'Helvetica-Bold');wrap(c,.9*inch,.78*inch,'First-response time, ticket completion, repeat usage, paid conversion and conversations resolved without a handoff.',10.8*inch,15,INK,20)
def gtm(c):
 base(c,9,'Go to market');title(c,'Distribution','Pilot through local business networks',"The first motion is founder-led and narrow: prove the workflow with businesses that already feel the support pain, then use outcomes and referrals to expand.")
 for i,(h,b) in enumerate([('1. Find','Local retailers, service operators and online sellers with visible message volume.'),('2. Prove','Run a focused pilot and measure response time, completion and repeat use.'),('3. Expand','Turn successful workflows into referrals, channel partnerships and vertical packages.')]):
  y=3.65*inch-i*.88*inch;t(c,.95*inch,y,h,16,CORAL,'Helvetica-Bold');wrap(c,3.0*inch,y,b,8.5*inch,15,INK,20)
def moat(c):
 base(c,10,'Defensibility');title(c,'Moat','The structured context compounds',"Sonrat's advantage is not a single speech model. It is the support context created at the moment a customer speaks and improved by every resolved workflow.")
 for x,h,b in [(.9,'Language context','Customer language, intent and history stay attached to the ticket.'),(4.85,'Action data','Next actions and outcomes improve routing and follow-up.'),(8.8,'Workflow fit','Vertical templates and integrations make switching costly.')]:
  t(c,x*inch,3.35*inch,h,17,INK,'Helvetica-Bold');wrap(c,x*inch,2.92*inch,b,3.3*inch,14,MUTED,20)
def roadmap(c):
 base(c,11,'Execution');title(c,'Milestones','From working platform to repeatable business',"The foundation is built. The next proof point is not more features; it is repeatable customer value and paid retention.")
 items=[('Built','Platform','Voice runtime, agents, support, sales, commerce, WhatsApp and dashboard source.'),('0-90 days','Pilot','5-10 businesses, workflow and pricing validation.'),('3-6 months','Integrate','Secure provider rollout, channel reliability and human handoff.'),('6-12 months','Scale','More languages, analytics, vertical playbooks and distribution.')];x=.88*inch
 for n,h,b in items:c.setFillColor(MINT if n=='Now' else colors.white);c.roundRect(x,1.2*inch,2.78*inch,3.1*inch,14,fill=1,stroke=0);t(c,x+.2*inch,3.78*inch,n,11,CORAL,'Helvetica-Bold');t(c,x+.2*inch,3.28*inch,h,16,INK,'Helvetica-Bold');wrap(c,x+.2*inch,2.85*inch,b,2.25*inch,12,MUTED,17);x+=3.0*inch
def ask(c):
 base(c,12,'The ask');title(c,'Pilot and funding','Help us make support conversations actionable',"We are looking for pilot businesses, design partners and early funding to validate the wedge before expanding channels and vertical workflows.")
 for x,h,b in [(.9,'Pilot partners','5-10 businesses with real support volume and multilingual customers.'),(4.85,'Capital','Fund the pilot, secure integrations and the first repeatable sales motion.'),(8.8,'Outcome','Prove faster response, clearer follow-up and paid retention.')]:
  t(c,x*inch,3.4*inch,h,16,CORAL,'Helvetica-Bold');wrap(c,x*inch,3.0*inch,b,3.3*inch,15,INK,21,'Helvetica-Bold')
 t(c,.9*inch,1.05*inch,'Sonrat Voice Bharat',24,GREEN,'Helvetica-Bold');t(c,.9*inch,.72*inch,'Voice support that respects how India speaks.',13,MUTED)

c=canvas.Canvas(str(OUT),pagesize=(W,H))
for fn in [cover,problem,why,solution,product,icp,market,model,gtm,moat,roadmap,ask]:fn(c);c.showPage()
c.save();print(OUT)
