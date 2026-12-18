/** An error that is safe to show to the client: status, stable code, Traditional Chinese message. */
export class AppError extends Error {
  constructor(status, code, message, extra) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}
export const notFound = () => new AppError(404, 'not_found', '找不到這個項目。')
export const unauthorized = () => new AppError(401, 'login_required', '請先登入。')
