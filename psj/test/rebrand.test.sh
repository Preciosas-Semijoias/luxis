#!/usr/bin/env bash
# Testa psj/rebrand.sh sobre uma cópia temporária de psj/test/fixtures.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RB="$HERE/../rebrand.sh"
T="$(mktemp -d)"; E="$(mktemp -d)"; E1="$E/e1"; E2="$E/e2"; trap 'rm -rf "$T" "$E"' EXIT
cp -R "$HERE/fixtures/." "$T/"
FAIL=0
ok()  { echo "ok   - $1"; }
bad() { echo "FAIL - $1"; FAIL=1; }
has() { grep -qF -- "$2" "$T/$1" && ok "$1 contém: $2" || bad "$1 deveria conter: $2"; }
hasnt() { grep -qF -- "$2" "$T/$1" && bad "$1 não deveria conter: $2" || ok "$1 não contém: $2"; }

PNG_SUM="$(shasum "$T/frontend/public/controle.png" | cut -d' ' -f1)"
OLD_SUM="$(shasum "$T/frontend/public/luxis-light.png" | cut -d' ' -f1)"
snap() { (cd "$T" && find . -type f -print0 | sort -z | xargs -0 shasum); }

bash "$RB" "$T" 2>"$E1"; RC=$?
[ "$RC" -eq 0 ] && ok "rebrand.sh sai com 0" || { bad "rebrand.sh saiu com $RC: $(cat "$E1")"; }

M=frontend/src/messages/pt.json
has $M 'Bem-vinda à Preciosas Semijoias'
has $M 'o sistema recalcula'
has $M 'Preciosas Semijoias: crie sua nova senha'
has $M 'In the system you see'
has $M 'Bem-vindo à Preciosas Semijoias!'
has frontend/src/app/layout.tsx "icon: '/favicon-preciosas.png'"
hasnt frontend/src/app/layout.tsx 'sparkle.svg'
has frontend/src/app/layout.tsx "title: 'Preciosas Semijoias'"
has $M 'ação não é ç'
S=frontend/src/session.ts
has $S 'preciosas_auth_token'
has $S 'a@preciosas.dev'
has $S 'noreply@preciosas.com.br'
has $S 'x@preciosas.local'
has $S 'x@preciosas.test'
has $S 'x@preciosas.com"'
has $S 'Preciosas@2026dev'
has backend/.env.example 'PRECIOSAS_PG_TEST_DB=preciosas_test'
has README.md 'Preciosas-Semijoias/luxis.git'
hasnt README.md 'Gabriel-Aguiar-Reis'
has README.md 'cd luxis'
has README.md '/preciosas-light.png'

# identificadores compostos não ganham espaço
C=backend/compostos.ts
has $C "'X-Preciosas-Client'"
has $C "req.headers['x-preciosas-client']"
has $C 'Só com X-Preciosas-Client: bearer'
has $C "'EnviarPelasIdentidadesDaPreciosas'"
has $C "'PreciosasApp'"
has $C "'my_Preciosas'"
has $C "'\\nPreciosas Semijoias em desenvolvimento\\n'"
hasnt $C 'Preciosas Semijoias-'
hasnt $C 'Preciosas Semijoias:'

# linhas que passaram de 80 colunas quebram como o biome (saída conferida com biome format)
diff -u "$HERE/expected/largura.tsx" "$T/frontend/src/fmt/largura.tsx" >"$E/fmt.diff" \
  && ok "quebra de linha igual à do biome" || bad "quebra de linha difere do biome: $(cat "$E/fmt.diff")"

# binário intacto e renomeado
[ -f "$T/frontend/public/preciosas-light.png" ] && ok "luxis-light.png renomeado" || bad "luxis-light.png não renomeado"
[ ! -e "$T/frontend/public/luxis-light.png" ] && ok "nome antigo removido" || bad "nome antigo ainda existe"
[ "$(shasum "$T/frontend/public/controle.png" | cut -d' ' -f1)" = "$PNG_SUM" ] && ok "png binário intocado pelas regras" || bad "png binário alterado"
[ "$(shasum "$T/frontend/public/preciosas-light.png" | cut -d' ' -f1)" != "$OLD_SUM" ] && ok "overlay substituiu o painel do login" || bad "overlay não substituiu preciosas-light.png"

# exceções intactas
has docs/superpowers/plan.md 'Luxis fica aqui'
has .github/workflows/ci.yml 'name: Luxis'
has package-lock.json '"luxis"'
has psj/nota.txt 'luxis'

# idempotência
BEFORE="$(snap)"
bash "$RB" "$T" 2>"$E2"; RC2=$?
[ "$RC2" -eq 0 ] && ok "2ª execução sai com 0" || bad "2ª execução saiu com $RC2"
[ "$BEFORE" = "$(snap)" ] && ok "2ª execução sem diferenças" || bad "2ª execução alterou arquivos"

# varredura final: luxis solto em arquivo deve falhar
printf 'Luxisx\n' > "$T/sobra.txt"; sed -i.bak 's/Luxisx/LuXis/' "$T/sobra.txt"; rm -f "$T/sobra.txt.bak"
bash "$RB" "$T" >/dev/null 2>&1 && bad "varredura deveria falhar com LuXis" || ok "varredura falha quando sobra luxis"

# lockfiles: nomes reais são exceção; "block"/"clock" não
L="$(mktemp -d)"; cp -R "$HERE/fixtures/." "$L/"
printf 'export const a = "Luxis"\n' > "$L/block-menu.tsx"; printf 'export const a = "Luxis"\n' > "$L/clock.tsx"
printf 'luxis@1\n' > "$L/yarn.lock"
bash "$RB" "$L" >/dev/null 2>&1
grep -q 'Preciosas Semijoias' "$L/block-menu.tsx" && ok "block-menu.tsx reescrito" || bad "block-menu.tsx não reescrito"
grep -q 'Preciosas Semijoias' "$L/clock.tsx" && ok "clock.tsx reescrito" || bad "clock.tsx não reescrito"
grep -qF 'luxis@1' "$L/yarn.lock" && ok "yarn.lock intacto" || bad "yarn.lock alterado"
grep -qF '"luxis"' "$L/package-lock.json" && ok "package-lock.json intacto" || bad "package-lock.json alterado"
rm -rf "$L"

# repo git real, acessado por caminho symlinkado: ignorados/não rastreados não são tocados
G="$(mktemp -d)"; mkdir "$G/real"; cp -R "$HERE/fixtures/." "$G/real/"
printf '.env\ndist/\n' > "$G/real/.gitignore"
printf 'SECRET=luxis\n' > "$G/real/.env"; mkdir "$G/real/dist"; printf 'Luxis build\n' > "$G/real/dist/out.js"
( cd "$G/real" && git init -q && git add -A && git add -f .github && git -c user.email=t@t -c user.name=t commit -qm fx )
ln -s "$G/real" "$G/link"
bash "$RB" "$G/link" >/dev/null 2>"$E/e3"; RC3=$?
[ "$RC3" -eq 0 ] && ok "git via symlink sai com 0" || bad "git via symlink saiu com $RC3: $(cat "$E/e3")"
grep -qF 'SECRET=luxis' "$G/real/.env" && ok ".env ignorado intacto" || bad ".env ignorado foi reescrito"
grep -qF 'Luxis build' "$G/real/dist/out.js" && ok "dist/ ignorado intacto" || bad "dist/ ignorado foi reescrito"
grep -qF 'Preciosas-Semijoias/luxis.git' "$G/real/README.md" && ok "rastreado reescrito via symlink" || bad "rastreado não reescrito via symlink"
rm -rf "$G"

# guarda: marca com espaço dentro de identificador faz a varredura falhar
W="$(mktemp -d)"; cp -R "$HERE/fixtures/." "$W/"
printf "const h = 'X-Preciosas Semijoias-Client'\n" > "$W/guarda.ts"
bash "$RB" "$W" >/dev/null 2>"$E/e4" && bad "guarda deveria falhar com identificador com espaço" \
  || { grep -q 'identificador com espaço: guarda.ts:1' "$E/e4" && ok "guarda dispara (guarda.ts:1)" || bad "guarda falhou sem apontar o arquivo: $(cat "$E/e4")"; }
printf "const h = 'Preciosas Semijoias_x'\n" > "$W/guarda.ts"
bash "$RB" "$W" >/dev/null 2>&1 && bad "guarda deveria falhar com marca antes de _" || ok "guarda dispara com marca antes de _"
rm -f "$W/guarda.ts"
bash "$RB" "$W" >/dev/null 2>"$E/e5" && ok "sem identificador com espaço a varredura passa (\\n não conta)" || bad "varredura falhou sem motivo: $(cat "$E/e5")"
rm -rf "$W"

# symlink não é seguido nem reescrito; lista vazia falha alto
K="$(mktemp -d)"; cp -R "$HERE/fixtures/." "$K/"
O="$(mktemp -d)"; printf 'Luxis fora da árvore\n' > "$O/fora.txt"
ln -s "$O/fora.txt" "$K/link.txt"
bash "$RB" "$K" >/dev/null 2>&1
grep -qF 'Luxis fora da árvore' "$O/fora.txt" && ok "alvo do symlink intacto" || bad "symlink foi seguido e o alvo reescrito"
[ -L "$K/link.txt" ] && ok "symlink continua symlink" || bad "symlink virou arquivo"
rm -rf "$K" "$O"
V="$(mktemp -d)"
bash "$RB" "$V" >/dev/null 2>"$E/e6" && bad "alvo vazio deveria falhar" \
  || { grep -q 'nenhum arquivo listado' "$E/e6" && ok "alvo vazio falha alto" || bad "alvo vazio falhou por outro motivo: $(cat "$E/e6")"; }
rm -rf "$V"

# Perfil label (preview/hml): troca só o texto visível; identificadores e nomes de arquivo ficam.
LB="$(mktemp -d)"; cp -R "$HERE/fixtures/." "$LB/"
printf '%s\n' "<h1>Bem-vinda ao Luxis</h1>" "const c = 'luxis_auth_token'; // Luxis@2026dev" "const n = 'Luxis';" > "$LB/frontend/label.tsx"
PSJ_PROFILE=label bash "$RB" "$LB" >/dev/null 2>"$E/lb" || bad "perfil label falhou: $(cat "$E/lb")"
grep -q 'Bem-vinda à Preciosas Semijoias' "$LB/frontend/label.tsx" && grep -q "n = 'Preciosas Semijoias'" "$LB/frontend/label.tsx" \
  && ok "label: troca o texto visível" || bad "label: texto visível não trocado"
grep -q "luxis_auth_token" "$LB/frontend/label.tsx" && grep -q 'Luxis@2026dev' "$LB/frontend/label.tsx" \
  && ok "label: identificador e senha de dev intactos" || bad "label: mexeu em identificador"
[ -f "$LB/frontend/public/luxis-light.png" ] && [ ! -e "$LB/frontend/public/preciosas-light.png.orig" ] \
  && cmp -s "$LB/frontend/public/luxis-light.png" "$HERE/../overlay/frontend/public/preciosas-light.png" \
  && ok "label: painel da Preciosas cobre o luxis-light.png" || bad "label: painel não cobriu luxis-light.png"
rm -rf "$LB"

[ "$FAIL" -eq 0 ] && echo "TODOS OS TESTES PASSARAM" || { echo "HÁ FALHAS"; exit 1; }
