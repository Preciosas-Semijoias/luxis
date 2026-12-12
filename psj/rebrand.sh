#!/usr/bin/env bash
# Uso: psj/rebrand.sh <diretório-alvo>
# Aplica psj/rules.txt aos arquivos de texto do alvo, renomeia arquivos com "luxis" no nome,
# copia psj/overlay/** e verifica que não sobrou "luxis" fora das exceções. Idempotente.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="${1:?uso: rebrand.sh <diretório-alvo>}"
TARGET="$(cd "$TARGET" && pwd -P)"
# Perfil: "completo" (padrão, usado pelo sync) ou "label" (só o texto visível; usado pelo preview
# contra o banco de desenvolvimento do Luxis: sem renomear arquivos nem varrer "luxis").
PROFILE="${PSJ_PROFILE:-completo}"
case "$PROFILE" in
  completo) RULES="$HERE/rules.txt" ;;
  label)    RULES="$HERE/rules-label.txt" ;;
  *) echo "rebrand: PSJ_PROFILE inválido: $PROFILE (use completo ou label)" >&2; exit 2 ;;
esac

# Exceções: nunca reescritas nem varridas.
is_excluded() {
  local p="$1" base="${1##*/}"
  case "$p" in
    .git/*|.superpowers/*|docs/superpowers/*|.github/workflows/*|psj/*|node_modules/*|*/node_modules/*) return 0 ;;
  esac
  case "$(printf '%s' "$base" | tr '[:upper:]' '[:lower:]')" in
    package-lock.json|yarn.lock|pnpm-lock.yaml|bun.lockb|composer.lock|cargo.lock|.terraform.lock.hcl|*.lock) return 0 ;;
  esac
  return 1
}

cd "$TARGET"

# Lista de arquivos (relativos), separados por NUL.
list_files() {
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1 && [ "$(git rev-parse --show-toplevel)" = "$TARGET" ]; then
    git ls-files -z --cached --others --exclude-standard
  else
    find . \( -name .git -o -name node_modules \) -prune -o -type f -print0
  fi
}

# Arquivos de texto não excluídos.
TEXT_FILES=()
LIST_TMP="$(mktemp)"; trap 'rm -f "$LIST_TMP"' EXIT
collect() {
  TEXT_FILES=()
  local f
  # Lista num arquivo (não em process substitution) para que falha do git/find derrube o script.
  list_files > "$LIST_TMP" || { echo "ERRO: não consegui listar os arquivos de $TARGET" >&2; exit 1; }
  [ -s "$LIST_TMP" ] || { echo "ERRO: nenhum arquivo listado em $TARGET" >&2; exit 1; }
  while IFS= read -r -d '' f; do
    f="${f#./}"
    [ -L "$f" ] && continue
    [ -f "$f" ] || continue
    is_excluded "$f" && continue
    [ -s "$f" ] || continue
    grep -Iq . "$f" 2>/dev/null || continue
    TEXT_FILES+=("$f")
  done < "$LIST_TMP"
}

# 1. Regras de conteúdo.
collect
CHANGED=0
if [ "${#TEXT_FILES[@]}" -gt 0 ]; then
  CHANGED=$(printf '%s\0' "${TEXT_FILES[@]}" | RULES="$RULES" perl -0777 -e '
    open my $rf, "<", $ENV{RULES} or die "sem rules.txt: $!";
    my @rules = do { local $/ = "\n"; grep { !/^\s*(#|$)/ } map { chomp; $_ } <$rf> };
    my $code = "sub { my \$c = shift;\n" . join("", map { "{ local \$_ = \$c; $_; \$c = \$_; }\n" } @rules) . "return \$c }";
    my $apply = eval $code or die "regra inválida: $@";
    my $n = 0;
    local $/ = "\0";
    while (my $path = <STDIN>) {
      chomp $path;
      open my $in, "<:raw", $path or die "$path: $!";
      local $/ = undef; my $old = <$in>; close $in;
      my $new = $apply->($old);
      if ($new ne $old) {
        open my $out, ">:raw", $path or die "$path: $!";
        print $out $new; close $out; $n++;
      }
    }
    print $n;
  ')
fi

# 2. Renomear arquivos/diretórios com "luxis" no nome (mais profundos primeiro).
RENAMED=0
[ "$PROFILE" = "label" ] || while IFS= read -r -d '' p; do
  p="${p#./}"
  is_excluded "$p" && continue
  dir="$(dirname "$p")"; base="$(basename "$p")"
  new="$(printf '%s' "$base" | sed -e 's/LUXIS/PRECIOSAS/g' -e 's/Luxis/Preciosas/g' -e 's/luxis/preciosas/g')"
  [ "$new" = "$base" ] && continue
  mv "$p" "$dir/$new"
  RENAMED=$((RENAMED + 1))
done < <(find . -depth -iname '*luxis*' -not -path './.git/*' -not -path '*/node_modules/*' -print0)

# 3. Overlay.
if [ -d "$HERE/overlay" ]; then
  cp -R "$HERE/overlay/." "$TARGET/"
  # Perfil label não renomeia arquivos: o overlay "preciosas-*" tem de cobrir o "luxis-*" que o
  # código ainda referencia.
  if [ "$PROFILE" = "label" ]; then
    while IFS= read -r -d '' o; do
      rel="${o#"$HERE/overlay/"}"
      old="$(dirname "$rel")/$(basename "$rel" | sed -e 's/preciosas/luxis/g')"
      if [ "$old" != "$rel" ] && [ -f "$TARGET/$old" ]; then cp "$o" "$TARGET/$old"; fi
    done < <(find "$HERE/overlay" -type f -iname '*preciosas*' -print0)
  fi
fi

# 3b. Tema: import no fim do globals.css (uma vez só) e themeColor do layout.
# Falha alto (exit 1) se os arquivos não existirem ou tiverem outra forma; o alvo
# precisa da estrutura de frontend (as fixtures de teste trazem versões mínimas).
GLOBALS="frontend/src/styles/globals.css"
LAYOUT="frontend/src/app/layout.tsx"
IMPORT_LINE='@import "./psj-theme.css";'
for f in "$GLOBALS" "$LAYOUT"; do
  [ -f "$f" ] || { echo "ERRO: $f não existe no alvo" >&2; exit 1; }
done
if ! grep -qxF "$IMPORT_LINE" "$GLOBALS"; then
  [ -z "$(tail -c1 "$GLOBALS")" ] || printf '\n' >> "$GLOBALS"
  printf '\n%s\n' "$IMPORT_LINE" >> "$GLOBALS"
fi
grep -qxF "$IMPORT_LINE" "$GLOBALS" || { echo "ERRO: import do tema ausente em $GLOBALS" >&2; exit 1; }
perl -0777 -i -pe '
  s{(prefers-color-scheme:\s*light\)\x27,\s*color:\s*\x27)#[0-9a-fA-F]{3,8}}{$1#faf6f0};
  s{(prefers-color-scheme:\s*dark\)\x27,\s*color:\s*\x27)#[0-9a-fA-F]{3,8}}{$1#0f1f1f};
' "$LAYOUT"
grep -q "color: '#faf6f0'" "$LAYOUT" && grep -q "color: '#0f1f1f'" "$LAYOUT" \
  || { echo "ERRO: themeColor não ajustado em $LAYOUT" >&2; exit 1; }

# 4. Varredura final: sobrou "luxis" fora das exceções e das ocorrências permitidas?
if [ "$PROFILE" = "label" ]; then
  echo "rebrand (label): $CHANGED arquivos reescritos" >&2
  exit 0
fi
collect
LEFT=0
if [ "${#TEXT_FILES[@]}" -gt 0 ]; then
  printf '%s\0' "${TEXT_FILES[@]}" | perl -0 -e '
    my $bad = 0;
    while (my $path = <STDIN>) {
      chomp $path;
      open my $in, "<:raw", $path or next;
      my $n = 0;
      local $/ = "\n";
      while (my $l = <$in>) {
        $n++;
        (my $t = $l) =~ s{Preciosas-Semijoias/luxis}{}gi;
        $t =~ s{cd luxis\b}{}g;
        if ($t =~ /luxis/i) { print STDERR "sobrou luxis: $path:$n\n"; $bad++; }
        # Guarda: marca com espaço dentro de identificador (X-Preciosas Semijoias-Client).
        # "\nPreciosas Semijoias" (quebra de linha em string) não conta.
        if ($l =~ /(?<!\\)[-_A-Za-z0-9]Preciosas Semijoias|Preciosas Semijoias[-_A-Za-z0-9]/) {
          print STDERR "identificador com espaço: $path:$n\n"; $bad++;
        }
      }
    }
    exit($bad ? 1 : 0);
  ' || LEFT=1
fi
while IFS= read -r -d '' p; do
  p="${p#./}"; is_excluded "$p" && continue
  echo "sobrou luxis no nome: $p" >&2; LEFT=1
done < <(find . -iname '*luxis*' -not -path './.git/*' -not -path '*/node_modules/*' -print0)

echo "rebrand: $CHANGED arquivos reescritos, $RENAMED renomeados" >&2
[ "$LEFT" -eq 0 ] || { echo "rebrand: FALHOU, sobrou 'luxis' ou identificador com espaço" >&2; exit 1; }
