// Frase que cita o WhatsApp da administração: o trecho some no link da
// revendedora (data-general-only).
export function WhatsappText({
  before,
  whatsapp,
  after
}: {
  before: string
  whatsapp: string
  after: string
}) {
  return (
    <>
      {before}
      <span data-general-only>{whatsapp}</span>
      {after}
    </>
  )
}
