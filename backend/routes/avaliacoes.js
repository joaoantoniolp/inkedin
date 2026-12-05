// backend/routes/avaliacoes.js
import express from 'express';
import db      from '../db.js';

const router = express.Router();

const queryOne = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row))));

const run = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.run(sql, params, function (err) { err ? reject(err) : resolve(this); }));

// ─── POST /api/avaliacoes ─────────────────────────────────────────────────────
// Cria a avaliação de um cliente para um tatuador. Se o cliente já avaliou,
// atualiza a anterior (a tabela tem UNIQUE(cliente_id, tatuador_id)).
router.post('/', async (req, res) => {
  const { cliente_id, tatuador_id, nota, comentario } = req.body;

  if (!cliente_id || !tatuador_id || nota === undefined) {
    return res.status(400).json({ success: false, message: 'Dados incompletos.' });
  }

  const notaNum = Number(nota);
  if (!Number.isInteger(notaNum) || notaNum < 1 || notaNum > 5) {
    return res.status(400).json({ success: false, message: 'A nota deve ser de 1 a 5.' });
  }

  try {
    // Só cliente avalia
    const cliente = await queryOne('SELECT tipo FROM usuarios WHERE id = ?', [cliente_id]);
    if (!cliente || cliente.tipo !== 'cliente') {
      return res.status(403).json({ success: false, message: 'Apenas clientes podem avaliar.' });
    }

    const tatuador = await queryOne('SELECT id FROM perfis_tatuadores WHERE id = ?', [tatuador_id]);
    if (!tatuador) {
      return res.status(404).json({ success: false, message: 'Tatuador não encontrado.' });
    }

    const texto = typeof comentario === 'string' ? comentario.trim().slice(0, 300) : '';

    await run(
      `INSERT INTO avaliacoes (cliente_id, tatuador_id, nota, comentario)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(cliente_id, tatuador_id)
       DO UPDATE SET nota = excluded.nota,
                     comentario = excluded.comentario,
                     criado_em = CURRENT_TIMESTAMP`,
      [cliente_id, tatuador_id, notaNum, texto || null]
    );

    // Recalcula a média do tatuador
    const media = await queryOne(
      'SELECT AVG(nota) AS media FROM avaliacoes WHERE tatuador_id = ?',
      [tatuador_id]
    );
    const arredondada = Math.round(media.media * 10) / 10;

    await run(
      'UPDATE perfis_tatuadores SET avaliacao_media = ? WHERE id = ?',
      [arredondada, tatuador_id]
    );

    res.json({ success: true, avaliacao_media: arredondada });
  } catch (err) {
    console.error('Erro ao salvar avaliação:', err);
    res.status(500).json({ success: false, message: 'Erro ao salvar avaliação.' });
  }
});

// ─── GET /api/avaliacoes/minha/:cliente_id/:tatuador_id ──────────────────────
// Devolve a avaliação que o cliente já fez (ou null), para preencher o formulário
router.get('/minha/:cliente_id/:tatuador_id', async (req, res) => {
  const { cliente_id, tatuador_id } = req.params;

  try {
    const avaliacao = await queryOne(
      'SELECT nota, comentario FROM avaliacoes WHERE cliente_id = ? AND tatuador_id = ?',
      [cliente_id, tatuador_id]
    );
    res.json({ success: true, data: avaliacao || null });
  } catch (err) {
    console.error('Erro ao buscar avaliação:', err);
    res.status(500).json({ success: false, message: 'Erro interno.' });
  }
});

export default router;