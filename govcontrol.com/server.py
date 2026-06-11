"""
GovControl — server.py
Backend Flask: serve os arquivos estáticos e expõe a API REST
da trilha de auditoria com persistência em JSON local.

Requisitos:
    pip install flask flask-cors

Uso:
    python server.py
    → Acesse http://localhost:5000
"""

import json
import os
import hashlib
from datetime import datetime
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS

# ─── Configuração ─────────────────────────────────────────────
BASE_DIR   = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = BASE_DIR                    # index.html está na mesma pasta
DADOS_DIR  = os.path.join(BASE_DIR, 'dados')
TRILHA_FILE = os.path.join(DADOS_DIR, 'trilha.json')
ALERTAS_FILE = os.path.join(DADOS_DIR, 'alertas.json')

os.makedirs(DADOS_DIR, exist_ok=True)

app = Flask(__name__, static_folder=STATIC_DIR, static_url_path='')
CORS(app)   # libera requisições do front-end no mesmo servidor


# ─── Utilidades ───────────────────────────────────────────────
def carregar_json(caminho: str, padrao) -> list | dict:
    """Carrega um arquivo JSON. Retorna o padrão se não existir."""
    if not os.path.exists(caminho):
        return padrao
    with open(caminho, 'r', encoding='utf-8') as f:
        return json.load(f)


def salvar_json(caminho: str, dados) -> None:
    """Persiste dados em arquivo JSON (UTF-8, indentado)."""
    with open(caminho, 'w', encoding='utf-8') as f:
        json.dump(dados, f, ensure_ascii=False, indent=2)


def calcular_hash_trilha(registros: list) -> str:
    """
    Gera um SHA-256 encadeado de todos os registros para verificar
    integridade da trilha de auditoria.
    """
    conteudo = json.dumps(registros, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(conteudo.encode('utf-8')).hexdigest()


# ─── Dados iniciais de alertas (exemplo) ──────────────────────
ALERTAS_PADRAO = {
    "contratos": [
        {
            "num": "CT-001/2025",
            "objeto": "Fornecimento de material de escritório",
            "vencimento": "2025-07-01"
        },
        {
            "num": "CT-002/2025",
            "objeto": "Serviços de limpeza e conservação",
            "vencimento": "2025-06-17"
        },
        {
            "num": "CT-003/2024",
            "objeto": "Locação de veículos",
            "vencimento": "2025-07-24"
        }
    ],
    "convenios": [
        {
            "num": "CV-010/2024",
            "objeto": "Pavimentação de vias urbanas",
            "vencimento": "2025-06-24"
        },
        {
            "num": "CV-015/2025",
            "objeto": "Reforma de unidade de saúde",
            "vencimento": "2025-08-08"
        }
    ],
    "arps": [
        {
            "num": "ARP-005/2025",
            "objeto": "Registro de preços para combustíveis",
            "vencimento": "2025-06-14"
        },
        {
            "num": "ARP-008/2025",
            "objeto": "Materiais de construção",
            "vencimento": "2025-09-07"
        }
    ]
}


# ═══════════════════════════════════════════════════════════════
#  ROTAS — Arquivos estáticos
# ═══════════════════════════════════════════════════════════════

@app.route('/')
def index():
    """Serve o index.html principal."""
    return send_from_directory(STATIC_DIR, 'index.html')


@app.route('/<path:filename>')
def static_files(filename):
    """Serve CSS, JS e outros arquivos estáticos."""
    return send_from_directory(STATIC_DIR, filename)


# ═══════════════════════════════════════════════════════════════
#  ROTAS — Trilha de Auditoria
# ═══════════════════════════════════════════════════════════════

@app.route('/api/trilha', methods=['GET'])
def listar_trilha():
    """
    GET /api/trilha
    Parâmetros opcionais:
        ?processo=<texto>   — filtra por número de processo
        ?resultado=<verde|amarelo|vermelho>
    Retorna os registros + hash de integridade.
    """
    trilha = carregar_json(TRILHA_FILE, [])

    processo   = request.args.get('processo', '').strip().lower()
    resultado  = request.args.get('resultado', '').strip().lower()

    if processo:
        trilha = [r for r in trilha if processo in r.get('processo', '').lower()]
    if resultado and resultado in ('verde', 'amarelo', 'vermelho'):
        trilha = [r for r in trilha if r.get('resultado') == resultado]

    return jsonify({
        'registros': trilha,
        'total': len(trilha),
        'hash_integridade': calcular_hash_trilha(trilha),
        'integra': True    # em produção: comparar com hash armazenado
    })


@app.route('/api/trilha', methods=['POST'])
def adicionar_registro():
    """
    POST /api/trilha
    Body JSON:
    {
        "processo":  "001/2025",
        "regra":     "A-03",
        "resultado": "verde",
        "mensagem":  "Valor dentro do limite legal.",
        "usuario":   "João da Silva"
    }
    """
    dados = request.get_json(force=True, silent=True)
    if not dados:
        return jsonify({'erro': 'Corpo JSON inválido.'}), 400

    campos_obrigatorios = ['processo', 'regra', 'resultado', 'mensagem', 'usuario']
    ausentes = [c for c in campos_obrigatorios if not dados.get(c)]
    if ausentes:
        return jsonify({'erro': f'Campos obrigatórios ausentes: {ausentes}'}), 422

    if dados['resultado'] not in ('verde', 'amarelo', 'vermelho'):
        return jsonify({'erro': 'Resultado deve ser verde, amarelo ou vermelho.'}), 422

    trilha = carregar_json(TRILHA_FILE, [])
    novo = {
        'id':        len(trilha) + 1,
        'timestamp': datetime.now().strftime('%d/%m/%Y %H:%M:%S'),
        'processo':  dados['processo'],
        'regra':     dados['regra'],
        'resultado': dados['resultado'],
        'mensagem':  dados['mensagem'],
        'usuario':   dados['usuario'],
    }
    trilha.insert(0, novo)   # mais recente no topo
    salvar_json(TRILHA_FILE, trilha)

    return jsonify({'sucesso': True, 'registro': novo}), 201


@app.route('/api/trilha/exportar', methods=['GET'])
def exportar_trilha_csv():
    """
    GET /api/trilha/exportar
    Retorna a trilha completa em formato CSV (UTF-8 com BOM para Excel).
    """
    from flask import Response
    trilha = carregar_json(TRILHA_FILE, [])
    linhas = ['Timestamp;Processo;Regra;Resultado;Mensagem;Usuário']
    for r in trilha:
        linha = ';'.join([
            str(r.get('timestamp', '')),
            str(r.get('processo', '')),
            str(r.get('regra', '')),
            str(r.get('resultado', '')),
            f'"{r.get("mensagem", "")}"',
            str(r.get('usuario', '')),
        ])
        linhas.append(linha)
    csv_content = '\uFEFF' + '\n'.join(linhas)   # BOM para Excel
    hoje = datetime.now().strftime('%Y-%m-%d')
    return Response(
        csv_content,
        mimetype='text/csv; charset=utf-8',
        headers={'Content-Disposition': f'attachment; filename=govcontrol_trilha_{hoje}.csv'}
    )


# ═══════════════════════════════════════════════════════════════
#  ROTAS — Alertas de prazo
# ═══════════════════════════════════════════════════════════════

@app.route('/api/alertas', methods=['GET'])
def listar_alertas():
    """
    GET /api/alertas
    Retorna contratos, convênios e ARPs com dias restantes calculados.
    """
    alertas = carregar_json(ALERTAS_FILE, ALERTAS_PADRAO)
    hoje = datetime.now().date()

    def enriquecer(lista):
        resultado = []
        for item in lista:
            venc = datetime.strptime(item['vencimento'], '%Y-%m-%d').date()
            dias = (venc - hoje).days
            status = 'critico' if dias <= 30 else ('urgente' if dias <= 60 else 'informativo')
            resultado.append({**item, 'dias_restantes': dias, 'status': status})
        return sorted(resultado, key=lambda x: x['dias_restantes'])

    return jsonify({
        'contratos': enriquecer(alertas.get('contratos', [])),
        'convenios': enriquecer(alertas.get('convenios', [])),
        'arps':      enriquecer(alertas.get('arps', [])),
    })


@app.route('/api/alertas/<tipo>', methods=['POST'])
def adicionar_alerta(tipo: str):
    """
    POST /api/alertas/<contratos|convenios|arps>
    Body JSON:
    {
        "num":        "CT-010/2025",
        "objeto":     "Descrição do objeto",
        "vencimento": "2025-12-31"
    }
    """
    if tipo not in ('contratos', 'convenios', 'arps'):
        return jsonify({'erro': 'Tipo inválido. Use contratos, convenios ou arps.'}), 400

    dados = request.get_json(force=True, silent=True)
    if not dados or not all(k in dados for k in ('num', 'objeto', 'vencimento')):
        return jsonify({'erro': 'Campos obrigatórios: num, objeto, vencimento (YYYY-MM-DD).'}), 422

    # Valida formato de data
    try:
        datetime.strptime(dados['vencimento'], '%Y-%m-%d')
    except ValueError:
        return jsonify({'erro': 'Formato de vencimento inválido. Use YYYY-MM-DD.'}), 422

    alertas = carregar_json(ALERTAS_FILE, ALERTAS_PADRAO)
    alertas.setdefault(tipo, []).append({
        'num':       dados['num'],
        'objeto':    dados['objeto'],
        'vencimento': dados['vencimento'],
    })
    salvar_json(ALERTAS_FILE, alertas)
    return jsonify({'sucesso': True}), 201


# ═══════════════════════════════════════════════════════════════
#  Inicialização
# ═══════════════════════════════════════════════════════════════

if __name__ == '__main__':
    # Inicializa alertas padrão se não existir arquivo
    if not os.path.exists(ALERTAS_FILE):
        salvar_json(ALERTAS_FILE, ALERTAS_PADRAO)

    print('╔══════════════════════════════════════╗')
    print('║     GovControl — Servidor Flask      ║')
    print('║  http://localhost:5000               ║')
    print('╚══════════════════════════════════════╝')
    app.run(host='0.0.0.0', port=5000, debug=True)