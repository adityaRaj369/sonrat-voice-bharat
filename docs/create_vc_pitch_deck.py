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
 base(c,2,'Problem');title(c,'The problem','A voice note is not a workflow',"Customers describe real issues in calls, chats and voice messages. Small teams still have to listen, interpret, copy details and decide what happens next.")
 for x,h,b in [(.85,'Customer friction','Long forms and typing create a barrier when speaking is easier.'),(4.75,'Team friction','Context gets lost across channels and follow-up depends on memory.'),(8.65,'Business cost','Slow or missed replies reduce trust and repeat purchase.')]:
  t(c,x*inch,3.35*inch,h,16,INK,'Helvetica-Bold');wrap(c,x*inch,2.95*inch,b,3.35*inch,14,MUTED,20)
 pill(c,.85*inch,1.35*inch,'Initial wedge: multilingual SMB support')
def why(c):
 base(c,3,'Why now');title(c,'The timing','India is already conversational',"Voice is familiar, smartphones are widespread and local businesses increasingly sell across chat, calls and digital storefronts. The missing layer is reliable action after the conversation.")
 t(c,.9*inch,3.45*inch,'Behavior',13,CORAL,'Helvetica-Bold');wrap(c,.9*inch,3.05*inch,'People want to speak naturally, switch languages and avoid repetitive forms.',3.4*inch,17,INK,24,'Helvetica-Bold')
 t(c,4.9*inch,3.45*inch,'Workflow',13,CORAL,'Helvetica-Bold');wrap(c,4.9*inch,3.05*inch,'Owners need a support task, not another unstructured message.',3.4*inch,17,INK,24,'Helvetica-Bold')
 t(c,8.9*inch,3.45*inch,'Platform',13,CORAL,'Helvetica-Bold');wrap(c,8.9*inch,3.05*inch,'Voice, messaging and CRM integrations can share one ticket model.',3.4*inch,17,INK,24,'Helvetica-Bold')
def solution(c):
 base(c,4,'Solution');title(c,'The product','Speak once. Leave with a next step.',"Sonrat listens in the customer's chosen language, replies clearly and creates a structured ticket for the business.")
 steps=[('01','Speak','Describe the issue naturally.'),('02','Understand','Identify the support intent.'),('03','Reply','Respond in the chosen language.'),('04','Act','Record the next action.')]
 x=.85*inch
 for n,h,b in steps:t(c,x,2.45*inch,n,25,CORAL,'Helvetica-Bold');t(c,x,2.03*inch,h,17,INK,'Helvetica-Bold');wrap(c,x,1.7*inch,b,2.3*inch,12,MUTED,16);x+=3.02*inch
 c.setStrokeColor(MINT);c.setLineWidth(3);c.line(1.1*inch,3.0*inch,11.8*inch,3.0*inch)
def product(c):
 base(c,5,'Product');title(c,'Working flow','A complete support moment in under a minute',"The prototype demonstrates the core loop without accounts, cloud services or API keys.")
 c.setFillColor(GREEN);c.roundRect(.9*inch,1.0*inch,5.25*inch,3.55*inch,18,fill=1,stroke=0);t(c,1.2*inch,4.12*inch,'CUSTOMER',10,MINT,'Helvetica-Bold');wrap(c,1.2*inch,3.65*inch,'“My order is late and I need help.”',4.35*inch,21,colors.white,28,'Helvetica-Bold');t(c,1.2*inch,2.35*inch,'Reply in English, Hindi or Hinglish',12,HexColor('#B7DCC5'))
 c.setFillColor(colors.white);c.roundRect(6.75*inch,1.0*inch,5.7*inch,3.55*inch,18,fill=1,stroke=0);t(c,7.08*inch,4.12*inch,'SUPPORT TICKET',10,CORAL,'Helvetica-Bold');t(c,7.08*inch,3.62*inch,'Order support',22,INK,'Helvetica-Bold');t(c,7.08*inch,3.12*inch,'Check order status and call back',14,MUTED);c.setStrokeColor(LINE);c.line(7.08*inch,2.58*inch,11.95*inch,2.58*inch);t(c,7.08*inch,2.18*inch,'Language',11,MUTED);t(c,10.25*inch,2.18*inch,'English',11,INK,'Helvetica-Bold');t(c,7.08*inch,1.75*inch,'Status',11,MUTED);t(c,10.25*inch,1.75*inch,'Ready for handoff',11,INK,'Helvetica-Bold')
def icp(c):
 base(c,6,'Customer');title(c,'Beachhead','The first buyer is a small support team',"Start with businesses where every missed message has a visible cost and the owner can approve a workflow change quickly.")
 for x,h,b in [(.9,'Local retail','Orders, delivery and returns across phone and chat.'),(4.85,'Services','Appointments, status updates and repeat questions.'),(8.8,'Online sellers','A growing message load without a dedicated support desk.')]:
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
 base(c,11,'Execution');title(c,'Milestones','Reliability before breadth',"The roadmap protects the core user experience while adding integrations only when the voice-to-ticket loop is reliable.")
 items=[('Now','Prototype','Secret-free demo and repeatable Docker start.'),('0-90 days','Pilot','5-10 businesses, workflow and pricing validation.'),('3-6 months','Integrate','Secure server-side AI, WhatsApp and telephony.'),('6-12 months','Scale','More languages, analytics and human handoff controls.')];x=.88*inch
 for n,h,b in items:c.setFillColor(MINT if n=='Now' else colors.white);c.roundRect(x,1.2*inch,2.78*inch,3.1*inch,14,fill=1,stroke=0);t(c,x+.2*inch,3.78*inch,n,11,CORAL,'Helvetica-Bold');t(c,x+.2*inch,3.28*inch,h,16,INK,'Helvetica-Bold');wrap(c,x+.2*inch,2.85*inch,b,2.25*inch,12,MUTED,17);x+=3.0*inch
def ask(c):
 base(c,12,'The ask');title(c,'Pilot and funding','Help us make support conversations actionable',"We are looking for pilot businesses, design partners and early funding to validate the wedge before expanding channels and vertical workflows.")
 for x,h,b in [(.9,'Pilot partners','5-10 businesses with real support volume and multilingual customers.'),(4.85,'Capital','Fund the pilot, secure integrations and the first repeatable sales motion.'),(8.8,'Outcome','Prove faster response, clearer follow-up and paid retention.')]:
  t(c,x*inch,3.4*inch,h,16,CORAL,'Helvetica-Bold');wrap(c,x*inch,3.0*inch,b,3.3*inch,15,INK,21,'Helvetica-Bold')
 t(c,.9*inch,1.05*inch,'Sonrat Voice Bharat',24,GREEN,'Helvetica-Bold');t(c,.9*inch,.72*inch,'Voice support that respects how India speaks.',13,MUTED)

c=canvas.Canvas(str(OUT),pagesize=(W,H))
for fn in [cover,problem,why,solution,product,icp,market,model,gtm,moat,roadmap,ask]:fn(c);c.showPage()
c.save();print(OUT)
