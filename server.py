"""运行 python server.py，浏览器进入同一房间即可开桌。"""
import json
import secrets
import sys
import threading
import time
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from game import Boat, require

ROOT=Path(__file__).resolve().parent
rooms={}
lock=threading.Lock()
DEFAULT_NAMES = ('老罗', '小满', '阿森', '海盐')

def player_name(raw, seat, names):
    require(isinstance(raw, str), '玩家 ID 格式错误')
    name = unicodedata.normalize('NFKC', raw).strip()
    if not name:
        choices = DEFAULT_NAMES[seat:] + DEFAULT_NAMES[:seat]
        return next(n for n in choices if n not in names)
    require(len(name) <= 12 and all(c.isalnum() or c in '_-' for c in name),
            '玩家 ID 最多 12 个字，可用中英文、数字、下划线和短横线')
    require(name.casefold() not in (n.casefold() for n in names), '房间内已有这个玩家 ID，请换一个')
    return name

class Room:
    def __init__(self, practice=False):
        self.practice=practice
        self.game=Boat()
        self.tokens=[]
        self.version=0
        self.deadline=None

    def tick(self):
        if self.deadline and self.game.phase=='谈判' and time.monotonic()>=self.deadline:
            self.game.phase='流单'
            self.game.payouts=[0]*4
            self.game.log.append('谈判超时，本船流单')
            self.version+=1

    def snapshot(self,i):
        return dict(self.game.view(i),version=self.version,players=len(self.tokens),
                    seconds=max(0,int(self.deadline-time.monotonic())) if self.deadline else 120)

class Handler(BaseHTTPRequestHandler):
    def send_data(self,data,ctype='application/json; charset=utf-8',status=200):
        if not isinstance(data,bytes): data=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type',ctype)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/':
            self.send_data((ROOT/'index.html').read_bytes(),'text/html; charset=utf-8')
        elif path in ('/ui.js','/style.css'):
            self.send_data((ROOT/path[1:]).read_bytes(),'text/javascript' if path.endswith('js') else 'text/css')
        else: self.send_data({'error':'地址不存在'},status=404)

    def do_POST(self):
        try:
            require(self.path=='/api','地址不存在')
            length=int(self.headers.get('Content-Length',0))
            require(0<length<=8192,'请求过大')
            data=json.loads(self.rfile.read(length))
            require(isinstance(data,dict),'请求格式错误')
            with lock:
                result=self.dispatch(data)
            self.send_data(result)
        except (ValueError,TypeError,KeyError) as error:
            self.send_data({'error':str(error)},status=400)

    def dispatch(self,data):
        cmd=data.get('cmd')
        code=data.get('room')
        if cmd in ('create','practice'):
            code=secrets.token_hex(3).upper()
            while code in rooms: code=secrets.token_hex(3).upper()
            room=Room(practice=(cmd=='practice'))
            if room.practice:
                # The player starts in the red cargo seat. Reserve their ID first.
                for i in (1, 0, 2, 3):
                    raw = data.get('name', '') if i == 1 else ''
                    room.game.names[i] = player_name(raw, i, room.game.names)
                room.tokens=[secrets.token_urlsafe(24) for _ in range(4)]
                rooms[code]=room
                return dict(room=code,tokens=room.tokens[:],seat=1)
        else:
            require(isinstance(code,str) and code in rooms,'找不到房间，请核对房间码')
            room=rooms[code]
            room.tick()
        if cmd in ('create','join'):
            require(len(room.tokens)<4,'房间已满')
            seat = len(room.tokens)
            room.game.names[seat] = player_name(data.get('name', ''), seat, room.game.names)
            token=secrets.token_urlsafe(24)
            room.tokens.append(token)
            rooms[code]=room
            if len(room.tokens)==4: room.deadline=time.monotonic()+120
            return dict(room=code,token=token)
        token=self.headers.get('Authorization','').removeprefix('Bearer ')
        require(token in room.tokens,'座位失效，请重新加入')
        seat=room.tokens.index(token)
        if cmd=='act':
            require(len(room.tokens)==4,'等待四人到齐')
            require(data.get('version')==room.version,'桌面已变化，请按最新状态再操作')
            if data.get('action')=='restart':
                require(seat==0 and room.game.phase in ('抵港','流单'),'当前不能重开')
                room.game=Boat(names=room.game.names[:])
                if not room.practice:
                    room.deadline=time.monotonic()+120
            else: room.game.act(seat,data)
            room.version+=1
        else: require(cmd=='read','未知操作')
        return room.snapshot(seat)

if __name__=='__main__':
    port=int(sys.argv[1]) if len(sys.argv)>1 else 3000
    print(f'港口已开放，端口 {port}',flush=True)
    ThreadingHTTPServer(('0.0.0.0',port),Handler).serve_forever()
