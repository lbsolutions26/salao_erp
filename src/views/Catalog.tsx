import { useState } from 'react'
import { MediaGallery } from '../components/MediaGallery'
import { Drawer, Field } from '../components/ui'
import { money } from '../format'
import { useStore } from '../store'

type ServiceForm = { id?: string; name: string; category: string; minutes: string; price: string; returnDays: string }
type ProductForm = { id?: string; name: string; price: string; stock: string }

const emptyService: ServiceForm = { name: '', category: 'Cabelo', minutes: '60', price: '100', returnDays: '0' }
const emptyProduct: ProductForm = { name: '', price: '50', stock: '0' }

export function Catalog() {
  const { services, products, appointments, addService, updateService, deleteService, addProduct, updateProduct, deleteProduct } = useStore()
  const [tab, setTab] = useState<'services' | 'products'>('services')
  const [serviceForm, setServiceForm] = useState<ServiceForm | null>(null)
  const [productForm, setProductForm] = useState<ProductForm | null>(null)
  const categories = Array.from(new Set(services.map((service) => service.category)))

  function saveService() {
    if (!serviceForm || !serviceForm.name.trim()) return
    const payload = {
      name: serviceForm.name.trim(),
      category: serviceForm.category.trim() || 'Outros',
      minutes: Math.max(15, Number(serviceForm.minutes) || 60),
      price: Math.max(0, Number(serviceForm.price) || 0),
      returnDays: Math.max(0, Math.round(Number(serviceForm.returnDays) || 0)),
    }
    if (serviceForm.id) updateService(serviceForm.id, payload)
    else addService(payload)
    setServiceForm(null)
  }

  function saveProduct() {
    if (!productForm || !productForm.name.trim()) return
    const payload = {
      name: productForm.name.trim(),
      price: Math.max(0, Number(productForm.price) || 0),
      stock: Math.max(0, Math.round(Number(productForm.stock) || 0)),
    }
    if (productForm.id) updateProduct(productForm.id, payload)
    else addProduct(payload)
    setProductForm(null)
  }

  return (
    <section className="page">
      <div className="page-head">
        <div className="seg">
          <button type="button" className={tab === 'services' ? 'on' : ''} onClick={() => setTab('services')}>Serviços</button>
          <button type="button" className={tab === 'products' ? 'on' : ''} onClick={() => setTab('products')}>Produtos</button>
        </div>
        <button type="button" className="btn primary" data-write="" onClick={() => (tab === 'services' ? setServiceForm(emptyService) : setProductForm(emptyProduct))}>
          Adicionar
        </button>
      </div>
      {tab === 'services' ? (
        <div className="cards">
          {categories.map((category) => (
            <section key={category}>
              <h3>{category}</h3>
              {services.filter((service) => service.category === category).map((service) => {
                const used = appointments.some((appt) => appt.serviceId === service.id)
                return (
                  <button type="button" className="card-row" key={service.id} onClick={() => setServiceForm({ id: service.id, name: service.name, category: service.category, minutes: String(service.minutes), price: String(service.price), returnDays: String(service.returnDays ?? 0) })}>
                    <strong>{service.name}</strong>
                    <span>{service.minutes} min</span>
                    <span>{money(service.price)}</span>
                    <em>{service.returnDays ? `${service.returnDays} dias` : used ? 'em uso' : 'livre'}</em>
                  </button>
                )
              })}
            </section>
          ))}
        </div>
      ) : (
        <div className="cards">
          {products.length === 0 ? <p className="empty">Nenhum produto no estoque.</p> : null}
          {products.map((product) => (
            <button type="button" className="card-row" key={product.id} onClick={() => setProductForm({ id: product.id, name: product.name, price: String(product.price), stock: String(product.stock) })}>
              <strong>{product.name}</strong>
              <span>{money(product.price)}</span>
              <span>{product.stock} un.</span>
            </button>
          ))}
        </div>
      )}
      {serviceForm ? (
        <Drawer
          title={serviceForm.id ? 'Editar serviço' : 'Novo serviço'}
          onClose={() => setServiceForm(null)}
          footer={
            <>
              {serviceForm.id ? (
                <button
                  type="button"
                  className="btn danger"
                  data-write=""
                  onClick={() => {
                    if (appointments.some((appt) => appt.serviceId === serviceForm.id)) return
                    deleteService(serviceForm.id!)
                    setServiceForm(null)
                  }}
                  disabled={appointments.some((appt) => appt.serviceId === serviceForm.id)}
                >
                  Excluir
                </button>
              ) : <span />}
              <button type="button" className="btn primary" data-write="" onClick={saveService}>Salvar</button>
            </>
          }
        >
          <div className="stack">
            <Field label="Nome"><input value={serviceForm.name} onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })} /></Field>
            <Field label="Categoria">
              <input list="cats" value={serviceForm.category} onChange={(e) => setServiceForm({ ...serviceForm, category: e.target.value })} />
              <datalist id="cats">{categories.map((category) => <option key={category} value={category} />)}</datalist>
            </Field>
            <div className="split">
              <Field label="Duração (min)"><input type="number" min={15} step={15} value={serviceForm.minutes} onChange={(e) => setServiceForm({ ...serviceForm, minutes: e.target.value })} /></Field>
              <Field label="Preço"><input type="number" min={0} step="0.01" value={serviceForm.price} onChange={(e) => setServiceForm({ ...serviceForm, price: e.target.value })} /></Field>
            </div>
            <Field label="Avisar depois de (dias)"><input type="number" min={0} step={1} value={serviceForm.returnDays} onChange={(e) => setServiceForm({ ...serviceForm, returnDays: e.target.value })} /></Field>
            <p className="hint">Zero não avisa. Coloração, por exemplo, 45 dias depois do procedimento.</p>
            {serviceForm.id ? <MediaGallery ownerKind="service" ownerId={serviceForm.id} /> : <p className="muted">Salve o serviço para guardar fotos e vídeos dele.</p>}
            {serviceForm.id && appointments.some((appt) => appt.serviceId === serviceForm.id) ? <p className="muted">Este serviço tem agendamentos, então não pode ser excluído.</p> : null}
          </div>
        </Drawer>
      ) : null}
      {productForm ? (
        <Drawer
          title={productForm.id ? 'Editar produto' : 'Novo produto'}
          onClose={() => setProductForm(null)}
          footer={
            <>
              {productForm.id ? <button type="button" className="btn danger" data-write="" onClick={() => { deleteProduct(productForm.id!); setProductForm(null) }}>Excluir</button> : <span />}
              <button type="button" className="btn primary" data-write="" onClick={saveProduct}>Salvar</button>
            </>
          }
        >
          <div className="stack">
            <Field label="Nome"><input value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} /></Field>
            <div className="split">
              <Field label="Preço"><input type="number" min={0} step="0.01" value={productForm.price} onChange={(e) => setProductForm({ ...productForm, price: e.target.value })} /></Field>
              <Field label="Estoque"><input type="number" min={0} step={1} value={productForm.stock} onChange={(e) => setProductForm({ ...productForm, stock: e.target.value })} /></Field>
            </div>
            {productForm.id ? <MediaGallery ownerKind="product" ownerId={productForm.id} /> : <p className="muted">Salve o produto para guardar fotos e vídeos dele.</p>}
          </div>
        </Drawer>
      ) : null}
    </section>
  )
}
