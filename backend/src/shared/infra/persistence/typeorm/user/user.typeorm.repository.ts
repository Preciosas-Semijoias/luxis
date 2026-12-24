import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { User } from '@/modules/user/domain/entities/user.entity'
import { UserRepository } from '@/modules/user/domain/repositories/user.repository'
import { UserTypeOrmEntity } from '@/shared/infra/persistence/typeorm/user/user.typeorm.entity'
import { UserMapper } from '@/shared/infra/persistence/typeorm/user/mappers/user.mapper'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserStatus } from '@/modules/user/domain/enums/user-status.enum'
import { UUID } from 'crypto'
import { SelectQueryBuilder } from 'typeorm'
import { UserPage } from '@/modules/user/domain/repositories/user.repository'
import {
  UserPageQueryDto,
  UserSortField
} from '@/modules/user/application/dtos/user-page-query.dto'
import {
  likeTerm,
  runPage
} from '@/shared/infra/persistence/typeorm/page-helpers'

/** Colunas permitidas na ordenação (lista branca; nunca texto livre). */
const SORT_COLUMNS: Record<UserSortField, string> = {
  fullName: "CONCAT(u.name, ' ', u.surname)",
  email: 'u.email',
  phone: 'u.phone',
  role: 'u.role',
  status: 'u.status'
}
import { Email } from '@/shared/common/value-object/email.vo'

@Injectable()
export class UserTypeOrmRepository implements UserRepository {
  constructor(
    @InjectRepository(UserTypeOrmEntity)
    private readonly repository: Repository<UserTypeOrmEntity>
  ) {}

  async findPage(
    query: UserPageQueryDto,
    options: { emailHidden?: boolean } = {}
  ): Promise<UserPage> {
    const hidden = options.emailHidden === true
    const base = () =>
      this.applyFilters(this.repository.createQueryBuilder('u'), query, hidden)
    return runPage({
      base,
      alias: 'u',
      // Sem acesso ao e-mail, ordenar por ele vazaria a ordem dos endereços.
      sortColumns: hidden
        ? { ...SORT_COLUMNS, email: SORT_COLUMNS.fullName }
        : SORT_COLUMNS,
      defaultSort: ['fullName', 'ASC'],
      query,
      toDomain: (entities) => entities.map(UserMapper.toDomain)
    })
  }

  private applyFilters(
    qb: SelectQueryBuilder<UserTypeOrmEntity>,
    query: UserPageQueryDto,
    emailHidden = false
  ) {
    const search = query.search?.trim()
    // Quem não vê o e-mail também não o usa como filtro (acertar o filtro revelaria o dado).
    if (search)
      qb.andWhere(
        emailHidden
          ? "(CONCAT(u.name, ' ', u.surname) ILIKE :term OR u.phone ILIKE :term)"
          : "(CONCAT(u.name, ' ', u.surname) ILIKE :term OR u.email ILIKE :term OR u.phone ILIKE :term)",
        { term: likeTerm(search) }
      )
    if (query.role?.length)
      qb.andWhere('u.role IN (:...roles)', { roles: query.role })
    return qb
  }

  async findAll(): Promise<User[]> {
    const entities = await this.repository.find({
      order: { name: 'ASC', surname: 'ASC' }
    })
    return entities.map(UserMapper.toDomain)
  }

  async findAllPending(): Promise<User[]> {
    const entities = await this.repository.find({
      where: { status: UserStatus.PENDING },
      order: { name: 'ASC', surname: 'ASC' }
    })
    return entities.map(UserMapper.toDomain)
  }

  async findById(id: UUID): Promise<User | null> {
    const entity = await this.repository.findOne({ where: { id } })
    if (!entity) return null
    return UserMapper.toDomain(entity)
  }

  async findManyByIds(ids: UUID[]): Promise<User[]> {
    const entities = await this.repository.findBy({ id: In(ids) })
    return entities.map(UserMapper.toDomain)
  }
  async findByEmail(email: Email): Promise<User | null> {
    const entity = await this.repository.findOne({
      where: { email: email.getValue() }
    })
    if (!entity) return null
    return UserMapper.toDomain(entity)
  }

  async create(user: User): Promise<User> {
    const entity = UserMapper.toTypeOrm(user)
    const savedEntity = await this.repository.save(entity)
    return UserMapper.toDomain(savedEntity)
  }

  async update(user: User): Promise<User> {
    const entity = UserMapper.toTypeOrm(user)
    const updatedEntity = await this.repository.save(entity)
    return UserMapper.toDomain(updatedEntity)
  }

  async bumpTokenVersion(id: UUID): Promise<number> {
    await this.repository.increment({ id }, 'tokenVersion', 1)
    const entity = await this.repository.findOne({ where: { id } })
    if (!entity) throw new NotFoundException('User not found')
    return entity.tokenVersion
  }

  async updateRole(id: UUID, role: Role, status?: UserStatus): Promise<User> {
    if (status) {
      await this.repository.update(id, { role, status })
    } else {
      await this.repository.update(id, { role })
    }
    const updatedEntity = await this.repository.findOne({ where: { id } })
    if (!updatedEntity) throw new NotFoundException('User not found')
    return UserMapper.toDomain(updatedEntity)
  }

  async delete(id: UUID): Promise<void> {
    await this.repository.delete(id)
  }

  async disable(id: UUID): Promise<User> {
    await this.repository.update(id, { status: UserStatus.DISABLED })
    const updatedEntity = await this.repository.findOne({ where: { id } })
    if (!updatedEntity) throw new NotFoundException('User not found')
    return UserMapper.toDomain(updatedEntity)
  }

  async updateLocation(
    id: UUID,
    lat: number | null,
    lng: number | null
  ): Promise<User> {
    await this.repository.update(id, { lat, lng })
    const entity = await this.repository.findOne({ where: { id } })
    if (!entity) throw new NotFoundException('User not found')
    return UserMapper.toDomain(entity)
  }

  async updateOrdersOptIn(id: UUID, enabled: boolean): Promise<User> {
    await this.repository.update(id, { ordersOptIn: enabled })
    const entity = await this.repository.findOne({ where: { id } })
    if (!entity) throw new NotFoundException('User not found')
    return UserMapper.toDomain(entity)
  }

  async updateStatus(id: UUID, status: UserStatus): Promise<User> {
    await this.repository.update(id, { status })
    const updatedEntity = await this.repository.findOne({ where: { id } })
    if (!updatedEntity) throw new NotFoundException('User not found')
    return UserMapper.toDomain(updatedEntity)
  }
}
