/** Ошибка команды: сообщение как в Linux и пояснение по-русски. */
export class ShellError extends Error {
  constructor(
    message: string,
    readonly hint = '',
  ) {
    super(message)
  }
}
