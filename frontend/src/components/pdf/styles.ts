import { StyleSheet } from '@react-pdf/renderer'
import { BRAND } from '@/lib/brand'

// Paleta do comprovante (impresso: tons sóbrios, um único destaque).
const ACCENT = BRAND.accent
const INK = '#1e293b'
const MUTED = '#64748b'
const LINE = '#e2e8f0'
const SOFT = '#f8fafc'

const styles = StyleSheet.create({
  page: {
    paddingBottom: 56,
    fontSize: 10.5,
    color: INK,
    backgroundColor: '#ffffff'
  },
  band: {
    backgroundColor: ACCENT,
    paddingHorizontal: 40,
    paddingVertical: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  brand: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#ffffff',
    letterSpacing: 3,
    textTransform: 'uppercase'
  },
  bandRight: { alignItems: 'flex-end' },
  bandTitle: { fontSize: 13, fontWeight: 'bold', color: '#ffffff' },
  bandMeta: { fontSize: 9, color: BRAND.onAccentSoft, marginTop: 3 },
  body: { paddingHorizontal: 40, paddingTop: 22 },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  infoCard: {
    width: '48.5%',
    backgroundColor: SOFT,
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 6,
    padding: 10
  },
  infoLabel: {
    fontSize: 8,
    fontWeight: 'bold',
    color: MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 4
  },
  infoValue: { fontSize: 11, fontWeight: 'bold', color: INK },
  infoSubValue: { fontSize: 9, color: MUTED, marginTop: 2 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: INK,
    marginTop: 22,
    marginBottom: 8
  },
  table: {
    borderWidth: 1,
    borderColor: LINE,
    borderRadius: 6,
    overflow: 'hidden'
  },
  tableHead: {
    flexDirection: 'row',
    backgroundColor: SOFT,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    paddingVertical: 6,
    paddingHorizontal: 10
  },
  th: {
    fontSize: 8,
    fontWeight: 'bold',
    color: MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.8
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: LINE },
  colIndex: { width: 24, color: MUTED, fontSize: 9 },
  colName: { flex: 1 },
  colSerial: { width: 130, fontSize: 9, color: MUTED },
  colPrice: { width: 80, textAlign: 'right', fontWeight: 'bold' },
  pieceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 5,
    paddingHorizontal: 10
  },
  piecePrice: { width: 80, textAlign: 'right', fontSize: 9, color: MUTED },
  productName: { fontSize: 10.5, fontWeight: 'bold' },
  installmentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 10
  },
  totals: {
    marginTop: 18,
    marginLeft: 'auto',
    width: '55%'
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    fontSize: 10,
    color: MUTED
  },
  totalBox: {
    marginTop: 6,
    backgroundColor: ACCENT,
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  totalLabel: { fontSize: 11, fontWeight: 'bold', color: '#ffffff' },
  totalValue: { fontSize: 16, fontWeight: 'bold', color: '#ffffff' },
  thanks: {
    marginTop: 28,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: 'bold',
    color: ACCENT
  },
  note: {
    marginTop: 4,
    textAlign: 'center',
    fontSize: 8.5,
    color: MUTED
  },
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 40,
    right: 40,
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: LINE,
    paddingTop: 8
  },
  footerText: { fontSize: 8, color: MUTED }
})

export default styles
