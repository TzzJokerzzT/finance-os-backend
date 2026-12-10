/**
 * Raíz de los errores de negocio. El dominio solo conoce un código estable; traducirlo
 * a un estado HTTP y a un mensaje en español es trabajo de la capa de presentación.
 */
export abstract class DomainError extends Error {
  abstract readonly code: string;

  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
