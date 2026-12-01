import { Schema, model } from 'mongoose';

// TODO 1 (concluído): validações, normalização (trim) e índice composto.
// Tags ficam embutidas (embedding) porque são pequenas e lidas junto com o produto.
// A referência para Category demonstra o relacionamento referencing.
const productSchema = new Schema(
  {
    nome: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    descricao: { type: String, trim: true, maxlength: 500 },
    preco: { type: Number, required: true, min: [0, 'preco não pode ser negativo.'] },
    estoque: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'estoque não pode ser negativo.'],
      validate: { validator: Number.isInteger, message: 'estoque deve ser um número inteiro.' },
    },
    ativo: { type: Boolean, default: true },
    categoriaId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
    tags: [{ type: String, trim: true }],
  },
  { timestamps: true },
);

// Índice composto para consultas recorrentes por categoria e situação (ativo).
productSchema.index({ categoriaId: 1, ativo: 1 });

export const Product = model('Product', productSchema);
