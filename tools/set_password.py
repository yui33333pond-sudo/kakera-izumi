"""ユリのパスワードを、自分で決めたものに変える（スマホで入るため）。
ターミナルで打つだけ。打った文字は画面に出ない。チャットには貼らない。
.yuri-login と GitHub の Secrets も新しいパスワードに合わせる。"""
import getpass, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from sb import SB, ROOT

def ask(msg):   # Mac の画面に入力欄を出す（打った文字は●で隠れる）。やめたら None
    r = subprocess.run(['osascript', '-e', f'display dialog "{msg}" default answer "" with hidden answer with title "ユリのパスワード" buttons {{"やめる", "OK"}} default button "OK"', '-e', 'text returned of result'], capture_output=True, text=True)
    return r.stdout.rstrip('\n') if r.returncode == 0 else None

def main():
    sb = SB()   # 今の .yuri-login で入る
    dialog = '--dialog' in sys.argv
    while True:
        a = ask('新しいパスワードを打ってください（8文字以上）') if dialog else getpass.getpass('新しいパスワード（8文字以上・画面には出ません）：')
        if a is None: print('やめました'); return
        if len(a) < 8: print('8文字以上にしてください'); continue
        b = ask('確かめのため、もう一度') if dialog else getpass.getpass('もう一度：')
        if b != a: print('2回が違いました。もう一度'); continue
        break
    sb._req('PUT', '/auth/v1/user', {'password': a})
    path = os.path.join(ROOT, '.yuri-login')
    s = open(path, encoding='utf-8').read()
    s = re.sub(r'(?m)^YURI_PASSWORD=.*$', lambda m: 'YURI_PASSWORD=' + a, s)
    open(path, 'w', encoding='utf-8').write(s); os.chmod(path, 0o600)
    mac = os.path.expanduser('~/Library/Application Support/yuri-detect/.yuri-login')   # 毎週の検知（install_detect.sh）の写し
    if os.path.exists(mac): open(mac, 'w', encoding='utf-8').write(s); os.chmod(mac, 0o600)
    r = subprocess.run(['gh', 'secret', 'set', 'YURI_PASSWORD'], input=a, text=True, cwd=ROOT, capture_output=True)
    print('変えました。スマホでは、メールアドレスとこのパスワードで入れます。' + ('' if r.returncode == 0 else '（GitHub の Secrets は変えられませんでした。毎週の検知は Mac で動くので困りません）'))

if __name__ == '__main__': main()
