"""直接运行 python -m unittest -v。经过 HTTP 测四个座位，覆盖授权、可见性与重试。"""
import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from server import Handler

class QuietHandler(Handler):
    def log_message(self,*args): pass

class TableTest(unittest.TestCase):
    def setUp(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),QuietHandler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.url='http://127.0.0.1:'+str(server.server_port)+'/api'
        self.code=None
        self.tokens=[]
        for seat in range(4):
            ticket=self.call(None,'create' if seat==0 else 'join')
            self.code=ticket['room']
            self.tokens.append(ticket['token'])

    def call(self,seat,cmd,**values):
        headers={'Content-Type':'application/json'}
        if seat is not None: headers['Authorization']='Bearer '+self.tokens[seat]
        payload=json.dumps(dict(room=self.code,cmd=cmd,**values)).encode()
        with urlopen(Request(self.url,payload,headers),timeout=3) as res: return json.load(res)

    def do(self,seat,action,**kw):
        version=self.call(seat,'read')['version']
        return self.call(seat,'act',version=version,action=action,**kw)

    def negotiate(self):
        for i,n in [(1,12),(2,8),(3,8)]:self.do(i,'offer',amount=n)
        self.do(0,'propose',owners=[1,2],amounts=[12,8])
        self.do(1,'sign')
        self.do(2,'sign')

    def teaching(self,cancel):
        self.negotiate()
        self.do(0,'pass')
        self.do(1,'pass')
        self.do(2,'play',card='独吞')
        self.do(3,'play',card='加征关税')
        self.do(0,'hook',target=1)
        if cancel:
            self.do(1,'play',card='稽查')
            order=[2,3,0]
        else:order=[1,2,3]
        for i in order:self.do(i,'pass')
        self.assertEqual(self.call(0,'read')['phase'],'封盘')
        self.assertEqual(self.do(0,'ship')['payouts'],[800,960,640,0] if cancel else [160,960,1280,0])
        with self.assertRaises(HTTPError):self.do(0,'ship')

    def test_private_practice_table(self):
        ticket=self.call(None,'practice',name='老罗')
        self.code=ticket['room']
        self.tokens=ticket['tokens']
        self.assertEqual(len(set(self.tokens)),4)
        with self.assertRaises(HTTPError): self.call(None,'join')
        view = self.call(1,'read')
        self.assertEqual(view['hand'],['稽查'])
        self.assertEqual(view['names'][1], '老罗')
        self.assertEqual(len(set(view['names'])), 4)
        self.teaching(False)
        self.do(0,'restart')
        self.teaching(True)

    def test_room_player_ids(self):
        ticket = self.call(None, 'create', name='  Sky_8  ')
        self.code = ticket['room']
        self.tokens = [ticket['token']]
        for bad in ['sKY_8', 'ＳＫＹ_８', '名字' * 7, '换\n行', '<tag>', 123]:
            with self.subTest(bad=bad), self.assertRaises(HTTPError):
                self.call(None, 'join', name=bad)
        self.assertEqual(self.call(0, 'read')['players'], 1)
        for name in ('桃子', '阿乐', 'Yuki-3'):
            self.tokens.append(self.call(None, 'join', name=name)['token'])
        names = ['Sky_8', '桃子', '阿乐', 'Yuki-3']
        for seat in range(4):
            self.assertEqual(self.call(seat, 'read')['names'], names)
        self.teaching(True)
        log = self.call(2, 'read')['log']
        self.assertIn('阿乐 打出「独吞」', log)
        self.assertIn('Sky_8 挂钩保护 桃子', log)
        self.assertIn('船长 Sky_8 发船，船款到账', log)
        self.assertEqual(self.do(0, 'restart')['names'], names)

    def test_hold_inspection(self):self.teaching(False)
    def test_play_inspection(self):self.teaching(True)

    def test_private_previews_match_actions_without_changing_the_table(self):
        self.negotiate()
        self.do(0, 'pass')
        self.assertEqual(self.call(1, 'read')['previews'], {})  # 还没有独吞可稽查
        self.do(1, 'pass')
        for seat, key, amounts, action in [
            (2, '独吞', [200, 0, 2800, 0], dict(action='play', card='独吞')),
            (3, '加征关税', [160, 0, 2240, 0], dict(action='play', card='加征关税')),
            (0, 'hook:1', [160, 960, 1280, 0], dict(action='hook', target=1)),
            (1, '稽查', [800, 960, 640, 0], dict(action='play', card='稽查')),
        ]:
            before = self.call(seat, 'read')
            self.assertEqual(before['previews'][key], amounts)
            self.assertEqual(self.call((seat + 1) % 4, 'read')['previews'], {})
            again = self.call(seat, 'read')
            for field in ('version', 'hand', 'forecast', 'log', 'payouts', 'turn'):
                self.assertEqual(before[field], again[field])
            self.assertEqual(self.do(seat, **action)['forecast'], amounts)

    def test_offer_limit_follows_cargo(self):
        for seat, limit in [(1, 20), (2, 10), (3, 10)]:
            with self.subTest(seat=seat):
                self.assertEqual(self.call(seat, 'read')['offerLimit'], limit)
                with self.assertRaises(HTTPError):
                    self.do(seat, 'offer', amount=30)
                self.assertNotIn(str(seat), self.call(0, 'read')['offers'])
                self.do(seat, 'offer', amount=limit)
                with self.assertRaises(HTTPError):
                    self.do(seat, 'offer', amount=limit + 1)
                self.assertEqual(self.call(0, 'read')['offers'][str(seat)], limit)

    def test_change_contract(self):
        self.do(1,'offer',amount=12)
        self.do(2,'offer',amount=8)
        self.do(3,'offer',amount=6)
        self.do(0,'propose',owners=[1,2],amounts=[12,8])
        self.do(1,'sign')
        s=self.do(0,'propose',owners=[1,3],amounts=[12,6])
        self.assertEqual(s['signed'],[0])
        with self.assertRaises(HTTPError): self.do(2,'sign')
        self.do(1,'sign')
        self.do(3,'sign')
        for i in range(4): self.do(i,'pass')
        self.assertEqual(self.do(0,'ship')['payouts'],[1200,1200,0,600])
        self.assertEqual(self.do(0,'restart')['phase'],'谈判')
    def test_visibility_and_turn(self):
        for seat,cards in enumerate([[],['稽查'],['独吞'],['加征关税']]):
            s=self.call(seat,'read')
            self.assertEqual(s['hand'],cards)
            self.assertNotIn('hands',s)
        self.negotiate()
        with self.assertRaises(HTTPError): self.do(3,'play',card='加征关税')
        with self.assertRaises(HTTPError): self.call(None,'read')

if __name__=='__main__':unittest.main()
