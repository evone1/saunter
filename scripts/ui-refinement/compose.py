# Builds labelled contact sheets from real browser captures in artifacts/ui-refinement/shots.
from PIL import Image, ImageDraw, ImageFont
import os, sys
S='artifacts/ui-refinement/shots'; OUT='artifacts/ui-refinement'
try: FONT=ImageFont.truetype('C:/Windows/Fonts/msjh.ttc',22)
except Exception: FONT=ImageFont.load_default()
def tile(path,crop=None,height=None):
    im=Image.open(os.path.join(S,path)).convert('RGB')
    if crop: im=im.crop(crop)
    if height and im.height!=height: im=im.resize((round(im.width*height/im.height),height),Image.LANCZOS)
    return im
def sheet(name,rows,gap=18,pad=24,label_h=38):
    rendered=[]
    for row in rows:
        ims=[(lab,tile(*spec)) for lab,spec in row]
        w=sum(i.width for _,i in ims)+gap*(len(ims)-1); h=max(i.height for _,i in ims)+label_h
        canvas=Image.new('RGB',(w,h),(246,245,238)); d=ImageDraw.Draw(canvas); x=0
        for lab,i in ims:
            d.text((x+2,6),lab,fill=(47,70,61),font=FONT); canvas.paste(i,(x,label_h)); x+=i.width+gap
        rendered.append(canvas)
    W=max(r.width for r in rendered)+pad*2; H=sum(r.height for r in rendered)+gap*(len(rendered)-1)+pad*2
    out=Image.new('RGB',(W,H),(246,245,238)); y=pad
    for r in rendered: out.paste(r,(pad,y)); y+=r.height+gap
    out.save(os.path.join(OUT,name),quality=88); print(name,out.size)

sheet('ui-refinement-poi-panel.jpg',[
  [('景點面板（1440×900，完整單頁）',('poi-panel-1440x900.png',(700,330,1440,900),None))],
  [('#咖啡與茶飲 等 4 個標籤',('poi-tags-osm-node-6317277998.png',None,440)),('#餐廳 #在地料理 …',('poi-tags-osm-node-12198922345.png',None,440)),('#餐廳 #中式料理 #素食 #純素',('poi-tags-osm-node-5283600323.png',None,440)),('#港口 #渡輪碼頭 #交通轉運',('poi-tags-port.png',None,440))]])
sheet('ui-refinement-trip-and-note.jpg',[
  [('加入旅程下拉選單（已加入 ✓）',('poi-trip-dropdown-open.png',None,520)),('選取後的成功回饋',('poi-trip-added-feedback.png',None,520)),('保存筆記 → ✓ 已保存',('poi-note-saved.png',None,520))]])
sheet('ui-refinement-poi-sizes.jpg',[
  [('1920×1080',('poi-panel-1920x1080.png',None,460)),('1366×768',('poi-panel-1366x768.png',None,460)),('1280×720',('poi-panel-1280x720.png',None,460))],
  [('第三人稱模式中直接切換景點',('poi-walk-mode.png',None,460))]])
sheet('ui-refinement-geography.jpg',[
  [('明信片：探索進度',('postcard-closed-1440x900.png',None,760)),('明信片：地理資訊展開',('postcard-geo-open-1440x900.png',None,760)),('1366×650 展開（無捲軸）',('postcard-open-1366x650.png',(0,0,420,650),760)),('3D 卡片：地理資訊',('grid-card-geo-open.png',None,560))]])
sheet('ui-refinement-mode-buttons.jpg',[[('第三人稱探索 hover（微縮俯瞰為選中狀態）',('mode-buttons-hover.png',None,260))]])
sheet('ui-refinement-tickets.jpg',[
  [('世界 → 小琉球（前往）',('ticket-outbound-island-1440x900.png',None,560)),('小琉球 → 白沙港埠（前往 3D）',('ticket-outbound-grid-1440x900.png',None,560))],
  [('白沙港埠 → 小琉球（回程）',('ticket-return-1440x900.png',None,560)),('載入失敗：重新載入／返回',('ticket-error.png',None,560))]])
sheet('ui-refinement-tickets-responsive.jpg',[
  [('1920×1080',('ticket-outbound-island-1920x1080.png',None,420)),('1366×768',('ticket-outbound-island-1366x768.png',None,420))],
  [('1280×720',('ticket-outbound-island-1280x720.png',None,420)),('1024×700',('ticket-outbound-island-1024x700.png',None,420))]])
sheet('ui-refinement-profile.jpg',[
  [('個人設定：上傳頭貼與名稱',('profile-settings-upload.png',(470,200,970,700),None)),('使用者選單（無頭貼）',('profile-menu.png',None,240)),('使用者選單（有頭貼）',('profile-menu-with-avatar.png',None,240))]])
sheet('ui-refinement-destination-hover.jpg',[
  [('目的地卡片：一般',('home-destination-rest.png',(90,440,560,720),None)),('目的地卡片：hover',('home-destination-hover.png',(90,440,560,720),None))]])
