"""Makes the pictures of the README. Needs Chrome."""

import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).parents[2]
FONT = ROOT / "renderer/src/assets/font/Exo2-SemiBold.ttf"
ICON = f'<img src="{(ROOT / "main/build/icons/256x256.png").as_uri()}" style="width:100%;height:100%">'

STYLE = f"""<meta charset="utf-8"><style>
@font-face {{ font-family: Exo2; src: url({FONT.as_uri()}); }}
* {{ box-sizing: border-box; margin: 0; }}
body {{ font: 26px/1.3 Exo2; color: #fff; }}
svg {{ width: 100%; height: 100%; display: block; }}
.step {{ width: 1200px; height: 560px; padding: 36px 44px; background: linear-gradient(160deg, #1a0b2e, #07040c 60%); }}
h1 {{ font-size: 36px; display: flex; gap: 18px; align-items: center; margin-bottom: 42px; }}
h1 b {{ width: 62px; height: 62px; border-radius: 50%; background: #9333ea; text-align: center; line-height: 62px; }}
.box {{ position: relative; background: #ece8f5; color: #222; border-radius: 12px; height: 350px; }}
.mark {{ outline: 6px solid #facc15; border-radius: 14px; }}
.abs {{ position: absolute; }}
.blue {{ background: #0a5fb4; height: 380px; width: 530px; padding: 30px; position: relative; color: #fff; font-size: 22px; }}
.blue h2 {{ font-size: 32px; font-weight: 400; margin-bottom: 22px; }}
.tip {{ color: #facc15; font-weight: 700; font-size: 30px; }}
</style>"""


def step(number, title, body):
    return f'<div class="step"><h1><b>{number}</b>{title}</h1>{body}</div>'


PICTURES = {
    "botao": (760, 150, f"""<div style="width:760px;height:150px;border-radius:44px;display:flex;align-items:center;justify-content:center;gap:34px;
      background:linear-gradient(100deg,#7e22ce,#3b0764);box-shadow:inset 0 0 0 3px #a855f7"><div style="width:112px;height:112px">{ICON}</div>
      <div><div style="font-size:50px;font-weight:700;line-height:1.1">Baixar o Exile Play</div><div style="color:#e9d5ff">Grátis, para Windows 10 e 11</div></div></div>"""),
    "passo2": (1200, 560, step(2, "Abra o arquivo que baixou", f"""<div class="box">
      <div class="abs" style="left:40px;top:30px;width:720px;height:66px;border-radius:33px;background:#fff;padding:16px 28px;color:#555">github.com/Willvinicius2/exile-will</div>
      <div class="abs mark" style="right:22px;top:140px;width:570px;height:116px;background:#fff;display:flex;gap:26px;align-items:center;padding:0 28px">
      <div style="width:74px;height:74px">{ICON}</div><div><div style="font-size:32px">Exile-Play-Setup.exe</div><div style="color:#777">Abrir arquivo</div></div></div>
      <div class="abs" style="left:56px;top:150px;width:420px;color:#7e22ce;font-weight:700;font-size:32px">Clique aqui, no canto de cima do navegador</div></div>""")),
    "passo3": (1200, 560, step(3, "Se aparecer o aviso azul do Windows", """<div style="display:flex;justify-content:space-between">
      <div class="blue"><h2>O Windows protegeu o computador</h2>(aviso de aplicativo não reconhecido)
      <div style="margin:20px 0 40px"><span class="mark" style="text-decoration:underline;padding:8px 12px;font-size:26px">Mais informações</span></div><div class="tip">Primeiro, clique aqui</div></div>
      <div class="blue"><h2>O Windows protegeu o computador</h2>Aplicativo: Exile-Play-Setup.exe<br>Fornecedor: Fornecedor desconhecido
      <div class="tip" style="margin:18px 0 26px">Depois, clique aqui</div><span class="mark" style="border:2px solid #fff;padding:12px 20px">Executar assim mesmo</span>
      <span class="abs" style="right:28px;bottom:42px;border:2px solid #9cc3ec;padding:12px 16px;color:#cfe3f7">Não executar</span></div></div>""")),
    "passo4": (1200, 560, step(4, "Pronto: procure o rosto roxo perto do relógio", f"""<div style="color:#d8b4fe;font-size:30px">Ele não abre janela nenhuma. Agora é só entrar no jogo.</div>
      <div class="tip" style="text-align:right;margin-top:60px">O Exile Play está aberto. Se não vir o<br>ícone, clique na setinha ^</div>
      <div style="margin-top:36px;background:#26222f;height:104px;border-radius:12px;display:flex;align-items:center;justify-content:flex-end;gap:40px;padding:0 30px">
      <span style="font-size:36px">^</span><div class="mark" style="padding:12px"><div style="width:60px;height:60px">{ICON}</div></div><div style="text-align:right">21:30<br>30/12/2026</div></div>""")),
}


def main():
    with tempfile.TemporaryDirectory() as tmp:
        for name, (width, height, body) in PICTURES.items():
            page = Path(tmp, "page.html")
            page.write_text(STYLE + body, encoding="utf-8")
            subprocess.run(
                ["google-chrome", "--headless=new", "--no-sandbox", "--hide-scrollbars", "--allow-file-access-from-files",
                 "--default-background-color=00000000", f"--window-size={width},{height}",
                 f"--screenshot={ROOT / 'docs' / name}.png", page.as_uri()],
                check=True, capture_output=True)


main()
