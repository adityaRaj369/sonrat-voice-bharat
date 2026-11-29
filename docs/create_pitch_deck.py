from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape
from reportlab.lib.units import inch
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "Sonrat-Voice-Bharat-Pitch-Deck.pdf"
W, H = 13.333 * inch, 7.5 * inch
BG = HexColor("#F7F7F2")
INK = HexColor("#14251E")
MUTED = HexColor("#617068")
GREEN = HexColor("#173F31")
MINT = HexColor("#C9F1D9")
CORAL = HexColor("#E87055")
LINE = HexColor("#DCE5DE")

def text(c, x, y, value, size=18, color=INK, font="Helvetica", leading=None):
    c.setFont(font, size)
    c.setFillColor(color)
    c.drawString(x, y, value)
    return leading or size * 1.25

def wrap(c, x, y, value, width, size=18, color=MUTED, leading=24, font="Helvetica"):
    words = value.split()
    line, lines = "", []
    for word in words:
        candidate = (line + " " + word).strip()
        if stringWidth(candidate, font, size) <= width:
            line = candidate
        else:
            lines.append(line); line = word
    if line: lines.append(line)
    for i, line in enumerate(lines): text(c, x, y - i * leading, line, size, color, font)
    return y - len(lines) * leading

def base(c, number, section):
    c.setFillColor(BG); c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setStrokeColor(LINE); c.setLineWidth(0.7); c.line(0.55*inch, 0.5*inch, W-0.55*inch, 0.5*inch)
    text(c, 0.62*inch, 0.28*inch, "SONRAT", 9, GREEN, "Helvetica-Bold")
    text(c, W-2.1*inch, 0.28*inch, section.upper(), 8, MUTED, "Helvetica-Bold")
    text(c, W-0.75*inch, 0.28*inch, f"{number:02d}", 8, MUTED, "Helvetica-Bold")

def title(c, kicker, heading, sub=None):
    text(c, 0.72*inch, H-0.82*inch, kicker.upper(), 10, CORAL, "Helvetica-Bold")
    text(c, 0.72*inch, H-1.35*inch, heading, 31, INK, "Helvetica-Bold")
    if sub: wrap(c, 0.72*inch, H-1.75*inch, sub, 8.8*inch, 14, MUTED, 19)

def pill(c, x, y, label, fill=MINT, fg=GREEN):
    width = stringWidth(label, "Helvetica-Bold", 10) + 24
    c.setFillColor(fill); c.roundRect(x, y, width, 24, 12, fill=1, stroke=0)
    text(c, x+12, y+7, label, 10, fg, "Helvetica-Bold")
    return width

def slide_cover(c):
    c.setFillColor(GREEN); c.rect(0,0,W,H,fill=1,stroke=0)
    c.setFillColor(MINT); c.circle(W-1.0*inch,H-0.85*inch,1.5*inch,fill=1,stroke=0)
    c.setFillColor(CORAL); c.circle(W-1.55*inch,H-1.28*inch,0.34*inch,fill=1,stroke=0)
    text(c, 0.78*inch, H-0.85*inch, "SONRAT", 14, MINT, "Helvetica-Bold")
    text(c, 0.78*inch, H-2.25*inch, "Voice support", 48, colors.white, "Helvetica-Bold")
    text(c, 0.78*inch, H-2.95*inch, "for Bharat", 48, MINT, "Helvetica-Bold")
    wrap(c, 0.82*inch, H-3.65*inch, "A voice-first customer support desk for India's small businesses.", 6.6*inch, 19, colors.white, 27)
    pill(c, 0.82*inch, 1.05*inch, "Hackathon prototype", fill=CORAL, fg=colors.white)
    text(c, 0.82*inch, 0.7*inch, "English  |  Hindi  |  Hinglish", 11, HexColor("#B7DCC5"))

def slide_problem(c):
    base(c,2,"Problem")
    title(c,"The gap","Support starts with a voice note", "Small businesses receive customer problems in calls, chats and voice messages. The work between hearing the issue and taking the next action remains manual.")
    x=0.8*inch; y=2.45*inch
    for head,body in [("Customer", "Typing a long support form is a barrier, especially when speaking feels more natural."),("Business", "A small team loses context across channels and must turn each message into a task."),("Opportunity", "Capture the customer's words once, then make the next action obvious.")]:
        c.setFillColor(colors.white); c.roundRect(x,y,3.65*inch,1.48*inch,14,fill=1,stroke=0)
        text(c,x+0.22*inch,y+1.08*inch,head,16,GREEN,"Helvetica-Bold")
        wrap(c,x+0.22*inch,y+0.82*inch,body,3.12*inch,11,MUTED,15)
        x+=4.05*inch

def slide_solution(c):
    base(c,3,"Solution")
    title(c,"The product","Speak once. Leave with a next step.", "Sonrat listens in the customer's chosen language, replies clearly and creates a structured support ticket for the business.")
    steps=[("01","Speak","Customer describes an issue naturally."),("02","Understand","Sonrat identifies the support intent."),("03","Reply","The assistant responds in the selected language."),("04","Act","A ticket records the issue and next action.")]
    x=0.8*inch
    for n,h,b in steps:
        text(c,x,2.35*inch,n,26,CORAL,"Helvetica-Bold"); text(c,x,1.98*inch,h,17,INK,"Helvetica-Bold"); wrap(c,x,1.68*inch,b,2.3*inch,11,MUTED,15); x+=3.05*inch
    c.setStrokeColor(MINT); c.setLineWidth(3); c.line(1.15*inch,2.9*inch,11.8*inch,2.9*inch)

def slide_demo(c):
    base(c,4,"Product")
    title(c,"Working flow","A complete support moment in under a minute", "The prototype already demonstrates the core loop without accounts, cloud services or API keys.")
    c.setFillColor(GREEN); c.roundRect(0.85*inch,1.0*inch,5.35*inch,3.65*inch,18,fill=1,stroke=0)
    text(c,1.15*inch,4.2*inch,"CUSTOMER",10,MINT,"Helvetica-Bold")
    wrap(c,1.15*inch,3.72*inch,'“My order is late and I need help.”',4.45*inch,22,colors.white,29,"Helvetica-Bold")
    text(c,1.15*inch,2.55*inch,"Sonrat replies in the chosen language",12,HexColor("#B7DCC5"))
    c.setFillColor(colors.white); c.roundRect(6.75*inch,1.0*inch,5.75*inch,3.65*inch,18,fill=1,stroke=0)
    text(c,7.08*inch,4.2*inch,"SUPPORT TICKET",10,CORAL,"Helvetica-Bold")
    text(c,7.08*inch,3.7*inch,"Order support",22,INK,"Helvetica-Bold")
    text(c,7.08*inch,3.2*inch,"Check order status and call back",14,MUTED)
    c.setStrokeColor(LINE); c.line(7.08*inch,2.65*inch,11.95*inch,2.65*inch)
    text(c,7.08*inch,2.25*inch,"Language",11,MUTED); text(c,10.3*inch,2.25*inch,"English",11,INK,"Helvetica-Bold")
    text(c,7.08*inch,1.8*inch,"Status",11,MUTED); text(c,10.3*inch,1.8*inch,"Ready for handoff",11,INK,"Helvetica-Bold")

def slide_users(c):
    base(c,5,"Users")
    title(c,"Beachhead","The first customer is a small support team", "Sonrat starts where every missed message has a visible cost: local retailers, service businesses and growing online sellers.")
    text(c,0.85*inch,3.3*inch,"Customer",12,CORAL,"Helvetica-Bold"); wrap(c,0.85*inch,2.95*inch,"Wants a fast answer without navigating a long form.",3.3*inch,17,INK,24,"Helvetica-Bold")
    text(c,4.8*inch,3.3*inch,"Owner",12,CORAL,"Helvetica-Bold"); wrap(c,4.8*inch,2.95*inch,"Needs every conversation to become a clear follow-up.",3.3*inch,17,INK,24,"Helvetica-Bold")
    text(c,8.75*inch,3.3*inch,"Support agent",12,CORAL,"Helvetica-Bold"); wrap(c,8.75*inch,2.95*inch,"Needs context, language and next action in one view.",3.3*inch,17,INK,24,"Helvetica-Bold")
    pill(c,0.85*inch,1.25*inch,"Initial pilot target: 5-10 businesses")

def slide_moat(c):
    base(c,6,"Positioning")
    title(c,"Why Sonrat","A workflow layer, not another inbox", "The product connects the customer's voice to the business action. The durable advantage is the structured support context created at the moment of conversation.")
    for i,(h,b) in enumerate([("Voice-native","The shortest path from a customer's words to a support request."),("Language-aware","English, Hindi and Hinglish at the entry point."),("Action-oriented","Every interaction ends with a proposed next step."),("Integration-ready","WhatsApp, telephony and CRM can plug in behind the same ticket model.")]):
        y=3.55*inch-(i%2)*1.55*inch; x=0.9*inch+(i//2)*6.0*inch
        text(c,x,y,h,17,INK,"Helvetica-Bold"); wrap(c,x,y-0.28*inch,b,4.7*inch,12,MUTED,16)

def slide_model(c):
    base(c,7,"Business")
    title(c,"Business model","Start with response time, expand with workflow", "Pricing and retention assumptions should follow the pilot. The initial product can charge per business workspace, with usage-based voice and messaging add-ons once value is proven.")
    rows=[("Pilot", "Owner-led onboarding and a focused support workflow"),("Core plan", "Workspace subscription for ticketing, language and team handoff"),("Expansion", "Usage-based voice, WhatsApp and telephony connectors")]
    y=3.6*inch
    for h,b in rows:
        c.setStrokeColor(LINE); c.line(0.9*inch,y-0.16*inch,12.1*inch,y-0.16*inch)
        text(c,0.9*inch,y,h,16,CORAL,"Helvetica-Bold"); text(c,3.0*inch,y,b,14,INK); y-=0.78*inch
    text(c,0.9*inch,1.0*inch,"Key validation metrics",12,MUTED,"Helvetica-Bold")
    wrap(c,0.9*inch,0.7*inch,"First-response time, ticket completion, repeat usage and the share of conversations resolved without a handoff.",10.8*inch,15,INK,21)

def slide_roadmap(c):
    base(c,8,"Launch")
    title(c,"Launch plan","A disciplined path from prototype to production", "Keep the core voice-to-ticket loop reliable before adding channels, languages or automation.")
    items=[("Now","Secret-free prototype", "Validate the flow with real customer stories."),("0-90 days","Pilot with local businesses", "Measure response time and ticket completion."),("3-6 months","Add secure integrations", "WhatsApp, telephony and server-side AI behind feature flags."),("6-12 months","Scale the support workflow", "More languages, analytics and human handoff controls.")]
    x=0.85*inch
    for n,h,b in items:
        c.setFillColor(MINT if n=="Now" else colors.white); c.roundRect(x,1.2*inch,2.75*inch,3.0*inch,15,fill=1,stroke=0)
        text(c,x+0.2*inch,3.78*inch,n,11,CORAL,"Helvetica-Bold"); text(c,x+0.2*inch,3.28*inch,h,16,INK,"Helvetica-Bold"); wrap(c,x+0.2*inch,2.88*inch,b,2.25*inch,12,MUTED,17); x+=3.0*inch

def slide_trust(c):
    base(c,9,"Trust")
    title(c,"Trust and access","Designed to work before the infrastructure is complex", "The hackathon build starts without secrets and keeps production credentials out of the browser. That makes the first demo reproducible and the future architecture safer.")
    text(c,0.9*inch,3.25*inch,"Demo today",13,CORAL,"Helvetica-Bold"); wrap(c,0.9*inch,2.9*inch,"Docker starts one self-contained app. Browser speech recognition handles voice input; a typed fallback keeps the flow usable.",4.6*inch,17,INK,24)
    text(c,6.7*inch,3.25*inch,"Production next",13,CORAL,"Helvetica-Bold"); wrap(c,6.7*inch,2.9*inch,"Provider keys stay server-side. Sensitive actions require confirmation. Human handoff and audit logs remain part of the rollout.",4.6*inch,17,INK,24)
    pill(c,0.9*inch,1.15*inch,"No API key required to run the prototype")

def slide_ask(c):
    base(c,10,"Next step")
    title(c,"The ask","Help us make every support conversation actionable", "We are looking for pilot businesses, early design partners and the right distribution partners across India's local commerce ecosystem.")
    text(c,0.9*inch,3.45*inch,"Pilot",15,CORAL,"Helvetica-Bold"); wrap(c,0.9*inch,3.08*inch,"5-10 businesses with real support volume and multilingual customers.",3.5*inch,18,INK,25,"Helvetica-Bold")
    text(c,4.85*inch,3.45*inch,"Learn",15,CORAL,"Helvetica-Bold"); wrap(c,4.85*inch,3.08*inch,"Measure what voice changes: response time, completion and repeat use.",3.5*inch,18,INK,25,"Helvetica-Bold")
    text(c,8.8*inch,3.45*inch,"Build",15,CORAL,"Helvetica-Bold"); wrap(c,8.8*inch,3.08*inch,"Turn one reliable conversation into a trusted support workflow.",3.5*inch,18,INK,25,"Helvetica-Bold")
    text(c,0.9*inch,1.05*inch,"Sonrat Voice Bharat",24,GREEN,"Helvetica-Bold")
    text(c,0.9*inch,0.72*inch,"Voice support that respects how India speaks.",13,MUTED)

c = canvas.Canvas(str(OUT), pagesize=(W,H))
for fn in [slide_cover, slide_problem, slide_solution, slide_demo, slide_users, slide_moat, slide_model, slide_roadmap, slide_trust, slide_ask]:
    fn(c); c.showPage()
c.save()
print(OUT)
