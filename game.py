"""首船：纯规则层，金额在结算时以分为单位。"""
from copy import deepcopy
from dataclasses import dataclass, field

CARGO = ['—', '红箱', '白箱', '白箱']
VALUES = [0, 20, 10, 10]

def require(ok, message):
    if not ok:
        raise ValueError(message)

@dataclass
class Boat:
    phase: str = '谈判'
    names: list = field(default_factory=lambda: [''] * 4)
    offers: dict = field(default_factory=dict)
    split: list = field(default_factory=list)
    owners: list = field(default_factory=list)
    signed: list = field(default_factory=list)
    hands: list = field(default_factory=lambda: [[], ['稽查'], ['独吞'], ['加征关税']])
    turn: int = 0
    passes: int = 0
    acted: bool = False
    hook: int | None = None
    thief: int | None = None
    tax: bool = False
    log: list = field(default_factory=list)
    payouts: list = field(default_factory=list)

    def forget_contract(self):
        self.split, self.owners, self.signed = [], [], []

    def act(self, seat, data):
        kind = data.get('action')
        if self.phase == '谈判':
            if kind in ('offer', 'withdraw'):
                require(seat != 0, '船长本轮不供货')
                if kind == 'offer':
                    amount = data.get('amount')
                    limit = VALUES[seat]
                    require(type(amount) is int and 0 <= amount <= limit,
                            f'{CARGO[seat]}要价须为 0 至 {limit} 金的整数')
                    self.offers[seat] = amount
                else:
                    require(seat in self.offers, '货箱尚未上架')
                    del self.offers[seat]
                if seat in self.owners:
                    self.forget_contract()
                return
            if kind == 'propose':
                require(seat == 0, '请由船长拟约')
                owners, amounts = data.get('owners'), data.get('amounts')
                require(isinstance(owners,list) and len(owners)==2 and all(type(i) is int and i in self.offers for i in owners) and owners[0]!=owners[1], '请选择两位不同的已上架货主')
                require(isinstance(amounts,list) and len(amounts)==2 and all(type(n) is int and n>=0 for n in amounts),'分账须为非负整数')
                pay = [0]*4
                pay[0] = sum(VALUES[i] for i in owners)-sum(amounts)
                require(pay[0]>=2,'船长至少保留 2 金')
                for i,n in zip(owners, amounts): pay[i] = n
                self.owners, self.split, self.signed = owners[:], pay, [0]
                self.log.append(f'船长 {self.names[seat]} 提交了新的分账协议')
                return
            if kind in ('sign','reject'):
                require(seat in self.owners,'仅入选货主可签约')
                if kind == 'reject':
                    self.forget_contract()
                    self.log.append(f'{self.names[seat]} 退回协议')
                else:
                    require(seat not in self.signed,'你已经签字')
                    self.signed.append(seat)
                    self.log.append(f'{self.names[seat]} 签字')
                    if len(self.signed)==3:
                        self.phase='混战'
                        self.log.append('协议签定，两箱进入装卸区')
                return
        if self.phase == '混战':
            require(self.turn==seat,'请等待自己的行动位')
            if kind=='pass':
                self.passes+=1
                self.log.append(f'{self.names[seat]} 过牌')
            else:
                if kind=='hook':
                    target=data.get('target')
                    require(seat==0 and self.hook is None and type(target) is int and target in self.owners,'请选择一只可挂钩的签约箱')
                    self.hook=target
                    note=f'挂钩保护 {self.names[target]}'
                else:
                    card=data.get('card')
                    require(kind=='play' and card in self.hands[seat],'手中没有这张牌')
                    if card=='独吞':
                        require(seat in self.owners and self.thief is None,'独吞需先入选')
                        self.thief=seat
                    elif card=='稽查':
                        require(self.thief is not None,'场上还没有独吞')
                        self.thief=None
                    elif card=='加征关税':
                        self.tax=True
                    self.hands[seat].remove(card)
                    note=f'打出「{card}」'
                self.log.append(f'{self.names[seat]} {note}')
                self.acted=True
                self.passes=0
            self.turn=(seat+1)%4
            if self.passes == (3 if self.acted else 4):
                self.phase='封盘'
            return
        if kind=='ship' and self.phase=='封盘' and seat==0:
            self.payouts=self.forecast()
            self.phase='抵港'
            self.log.append(f'船长 {self.names[seat]} 发船，船款到账')
            return
        raise ValueError('当前阶段不能执行这个动作')

    def forecast(self):
        if not self.split: return []
        factor = 80 if self.tax else 100
        pay=[n*factor for n in self.split]
        if self.thief is not None:
            total=sum(pay)
            pay=[2*factor,0,0,0]
            if self.hook is not None:
                pay[self.hook]=self.split[self.hook]*factor
            pay[self.thief]+=total-sum(pay)
        return pay

    def previews(self, seat):
        """只试算当前行动者自己的选项，复用出牌校验和结算规则。"""
        if self.phase != '混战' or self.turn != seat:
            return {}
        options = {card: dict(action='play', card=card) for card in self.hands[seat]}
        if seat == 0 and self.hook is None:
            for owner in self.owners:
                options[f'hook:{owner}'] = dict(action='hook', target=owner)
        results = {}
        for key, action in options.items():
            trial = deepcopy(self)
            try:
                trial.act(seat, action)
            except ValueError:
                continue
            results[key] = trial.forecast()
        return results

    def view(self,seat):
        state={k:deepcopy(v) for k,v in vars(self).items() if k!='hands'}
        state['offerLimit'] = VALUES[seat]
        state['cargoValues'] = VALUES.copy()
        state['previews'] = self.previews(seat)
        state.update(forecast=self.forecast(),hand=self.hands[seat][:], counts=list(map(len,self.hands)),seat=seat)
        return state
