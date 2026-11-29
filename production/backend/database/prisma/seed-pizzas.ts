import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PIZZAS = [
  // 1. Classic Veg
  {
    sku: "PIZZA-MARG-01",
    name: "Margherita Classic Pizza",
    category: "Classic Veg",
    priceMinor: 29900,
    currency: "INR",
    stock: 50,
    imageUrl: "https://images.unsplash.com/photo-1604382355076-af4b0eb60143?w=600&auto=format&fit=crop&q=80",
    description: "Classic Italian hand-tossed crust topped with rich San Marzano tomato sauce, fresh mozzarella cheese, and aromatic sweet basil leaves.",
  },
  {
    sku: "PIZZA-FARM-02",
    name: "Farmhouse Fresh Veggie Pizza",
    category: "Classic Veg",
    priceMinor: 39900,
    currency: "INR",
    stock: 45,
    imageUrl: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80",
    description: "Loaded with crunchy green capsicum, juicy ripe tomatoes, sweet golden corn, and earthy sliced mushrooms on herb mozzarella.",
  },
  {
    sku: "PIZZA-DBLCHEESE-03",
    name: "Double Cheese Margherita Pizza",
    category: "Classic Veg",
    priceMinor: 36900,
    currency: "INR",
    stock: 40,
    imageUrl: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=600&auto=format&fit=crop&q=80",
    description: "Extra thick layer of molten golden mozzarella cheese baked to gooey bubbly perfection over signature marinara and herb crust.",
  },

  // 2. Gourmet Veg
  {
    sku: "PIZZA-PANEER-04",
    name: "Paneer Tikka Supreme Pizza",
    category: "Gourmet Veg",
    priceMinor: 44900,
    currency: "INR",
    stock: 35,
    imageUrl: "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=600&auto=format&fit=crop&q=80",
    description: "Tandoori marinated spicy cottage cheese paneer cubes, roasted red peppers, crisp onions, and refreshing mint mayo drizzle.",
  },
  {
    sku: "PIZZA-MEXVEG-05",
    name: "Spicy Mexican Fiesta Veg Pizza",
    category: "Gourmet Veg",
    priceMinor: 42900,
    currency: "INR",
    stock: 30,
    imageUrl: "https://images.unsplash.com/photo-1593560708920-61dd98c46a4e?w=600&auto=format&fit=crop&q=80",
    description: "Zesty Mexican herb salsa sauce, sliced pickled jalapenos, spicy red paprika, black olives, onions, and melted cheddar-mozzarella blend.",
  },
  {
    sku: "PIZZA-TRUFFLE-06",
    name: "Truffle Mushroom & Spinach Pizza",
    category: "Gourmet Veg",
    priceMinor: 49900,
    currency: "INR",
    stock: 25,
    imageUrl: "https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?w=600&auto=format&fit=crop&q=80",
    description: "Gourmet white garlic cream sauce, sautéed forest mushrooms, baby spinach, aged parmesan shavings, and black truffle oil drizzle.",
  },

  // 3. Classic Non-Veg
  {
    sku: "PIZZA-PEPP-07",
    name: "Pepperoni Feast Pizza",
    category: "Classic Non-Veg",
    priceMinor: 52900,
    currency: "INR",
    stock: 40,
    imageUrl: "https://images.unsplash.com/photo-1628840042765-356cda07504e?w=600&auto=format&fit=crop&q=80",
    description: "Crispy cupped pepperoni slices layered generously over bubbly mozzarella cheese, Italian oregano, and slow-simmered tomato sauce.",
  },
  {
    sku: "PIZZA-BBQCHK-08",
    name: "Smoked BBQ Chicken Pizza",
    category: "Classic Non-Veg",
    priceMinor: 47900,
    currency: "INR",
    stock: 35,
    imageUrl: "https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=600&auto=format&fit=crop&q=80",
    description: "Slow-smoked tender chicken breast tossed in sweet and tangy hickory BBQ sauce with caramelised red onions and coriander.",
  },
  {
    sku: "PIZZA-CHKGOLD-09",
    name: "Chicken Golden Delight Pizza",
    category: "Classic Non-Veg",
    priceMinor: 46900,
    currency: "INR",
    stock: 35,
    imageUrl: "https://images.unsplash.com/photo-1590947132387-155cc02f3212?w=600&auto=format&fit=crop&q=80",
    description: "Double seasoned barbecue chicken, herbed juicy chicken meatballs, and golden sweet corn on melted mozzarella cheese.",
  },

  // 4. Specialty Non-Veg
  {
    sku: "PIZZA-PERICHK-10",
    name: "Fiery Peri-Peri Chicken Pizza",
    category: "Specialty Non-Veg",
    priceMinor: 49900,
    currency: "INR",
    stock: 30,
    imageUrl: "https://images.unsplash.com/photo-1588315029754-2dd089d39a1a?w=600&auto=format&fit=crop&q=80",
    description: "Spicy bird's eye peri-peri marinated chicken breast, sliced spicy jalapenos, red paprika, and a creamy garlic mayo swirl.",
  },
  {
    sku: "PIZZA-BUTTERCHK-11",
    name: "Butter Chicken Makhani Pizza",
    category: "Specialty Non-Veg",
    priceMinor: 51900,
    currency: "INR",
    stock: 25,
    imageUrl: "https://images.unsplash.com/photo-1600028068383-ea11a7a101f3?w=600&auto=format&fit=crop&q=80",
    description: "Rich creamy makhani butter gravy base, tandoori roasted chicken tikka cubes, fragrant kasuri methi, and molten mozzarella.",
  },
  {
    sku: "PIZZA-MEATOVER-12",
    name: "Meat Lovers Supreme Pizza",
    category: "Specialty Non-Veg",
    priceMinor: 57900,
    currency: "INR",
    stock: 20,
    imageUrl: "https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=600&auto=format&fit=crop&q=80",
    description: "The ultimate carnivore feast: crispy pepperoni, spiced sausage crumble, grilled herb chicken breast, and smoky bacon bits.",
  },

  // 5. Artisanal Thin Crust
  {
    sku: "PIZZA-BURRATA-13",
    name: "Artisanal Burrata & Pesto Pizza",
    category: "Artisanal Thin Crust",
    priceMinor: 54900,
    currency: "INR",
    stock: 20,
    imageUrl: "https://images.unsplash.com/photo-1528137871618-79d2761e3fd5?w=600&auto=format&fit=crop&q=80",
    description: "Wood-fired artisanal thin crust with whole creamy Italian Burrata ball, Genovese basil pesto, and blistered sweet cherry tomatoes.",
  },
  {
    sku: "PIZZA-4CHEESE-14",
    name: "Quattro Formaggi (Four Cheese) Pizza",
    category: "Artisanal Thin Crust",
    priceMinor: 52900,
    currency: "INR",
    stock: 25,
    imageUrl: "https://images.unsplash.com/photo-1541745537411-b8046dc6d66c?w=600&auto=format&fit=crop&q=80",
    description: "Decadent four-cheese blend: rich mozzarella, aged parmesan, gorgonzola blue cheese, and creamy melted fontina cheese.",
  },

  // 6. Sides & Desserts
  {
    sku: "SIDE-GBREAD-15",
    name: "Cheesy Stuffed Garlic Breadsticks",
    category: "Sides & Desserts",
    priceMinor: 17900,
    currency: "INR",
    stock: 60,
    imageUrl: "https://images.unsplash.com/photo-1619895092538-128341789043?w=600&auto=format&fit=crop&q=80",
    description: "Golden-baked crispy breadsticks loaded with gooey melted mozzarella cheese, garlic herb butter, and spicy jalapenos.",
  },
  {
    sku: "SIDE-LAVA-16",
    name: "Molten Choco Lava Cake",
    category: "Sides & Desserts",
    priceMinor: 12900,
    currency: "INR",
    stock: 50,
    imageUrl: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80",
    description: "Warm chocolate sponge cake filled with luscious liquid molten dark chocolate that oozes with every bite.",
  },
];

async function main() {
  const org = await prisma.organization.findFirst();
  if (!org) {
    throw new Error("No organization found in database");
  }

  console.log(`Working with organization: ${org.name} (${org.id})`);

  // Disconnect existing order items so foreign keys don't block deletion
  await prisma.companyOrderItem.updateMany({
    data: { productId: null },
  });

  // Delete all existing products
  const deleted = await prisma.companyProduct.deleteMany({
    where: { organizationId: org.id },
  });
  console.log(`Deleted ${deleted.count} old products.`);

  // Find Customer Support & Company Agent if exists
  const companyAgent = await prisma.agent.findFirst({
    where: {
      organizationId: org.id,
      name: { contains: "Company Agent", mode: "insensitive" },
    },
    include: { versions: true },
  });

  // Insert pizzas
  for (const pizza of PIZZAS) {
    await prisma.companyProduct.create({
      data: {
        organizationId: org.id,
        agentId: companyAgent ? companyAgent.id : null,
        sku: pizza.sku,
        name: pizza.name,
        category: pizza.category,
        priceMinor: pizza.priceMinor,
        currency: pizza.currency,
        stock: pizza.stock,
        imageUrl: pizza.imageUrl,
        description: pizza.description,
        isActive: true,
      },
    });
  }

  console.log(`Successfully added ${PIZZAS.length} Pizzas with multiple categories and images!`);

  // Update company agent configuration and prompt layers if found
  if (companyAgent) {
    const draftConfig = (companyAgent.draftConfig as any) || {};
    const company = draftConfig.company || {};
    company.companyName = "Sonrat Pizzeria & Kitchen";
    company.companyDescription =
      "Authentic artisanal and wood-fired pizzas, cheesy sides, and molten desserts delivered hot and fast.";

    draftConfig.company = company;
    draftConfig.products = PIZZAS.map((p) => ({
      name: p.name,
      sku: p.sku,
      category: p.category,
      priceMinor: p.priceMinor,
      currency: p.currency,
      description: p.description,
      availability: "In Stock",
      pricingNotes: `₹${p.priceMinor / 100}`,
      benefits: ["Fresh ingredients", "Fast 30-min hot delivery"],
      features: [p.category, "Oven baked"],
    }));

    await prisma.agent.update({
      where: { id: companyAgent.id },
      data: { draftConfig },
    });

    // Update active version config too
    const activeVersion = companyAgent.versions.find((v) => v.status === "ACTIVE");
    if (activeVersion) {
      const vConfig = (activeVersion.config as any) || {};
      vConfig.company = company;
      vConfig.products = draftConfig.products;
      await prisma.agentVersion.update({
        where: { id: activeVersion.id },
        data: { config: vConfig },
      });
    }

    console.log(`Updated Agent "${companyAgent.name}" config with pizza catalog & company details.`);
  }
}

main()
  .catch((err) => {
    console.error("Error migrating products:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
