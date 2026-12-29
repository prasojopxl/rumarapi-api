import { endpoint } from '../../lib/api-router';

export const schema = {
  listCategories: endpoint('get', '/categories'),
  getCategory: endpoint('get', '/categories/{categoryId}'),
  createCategory: endpoint('post', '/categories'),
  updateCategory: endpoint('patch', '/categories/{categoryId}'),
  deleteCategory: endpoint('delete', '/categories/{categoryId}'),
};
